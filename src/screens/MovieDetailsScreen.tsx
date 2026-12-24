import React, { startTransition, useCallback, useEffect, useRef, useState } from "react";
import { View, Text, Image, ScrollView, StyleSheet, Dimensions, ActivityIndicator, Animated, NativeModules, NativeEventEmitter, findNodeHandle } from "react-native";
import LinearGradient from "react-native-linear-gradient";
import { Play, Plus, Users, Check, Languages, Scissors } from "lucide-react-native";
import type { Movie, Season, Episode, StreamServer, SubtitleTrack, SourceVersion, PlaybackMapping } from "../api";
import { rememberSeasonArt } from "../seasonArt";
import { findSourceVersions, posterUrl, fetchCollection, fetchMovieDetail, fetchShowDetail, fetchEpisodePlayback, fetchCinemanaMoviePlayback, fetchCeeMoviePlayback, findCinemanaMatch, findCeeMatch, bestQualityLabel } from "../api";
import { pickBestServers } from "../streamSelect";
import { collectWithGrace } from "../race";
import { noticeCannotPlay } from "../notice";
import Focusable from "../components/Focusable";
import FocusRing from "../components/FocusRing";
import MovieCard from "../components/MovieCard";
import ComingSoonBadge from "../components/ComingSoonBadge";
import CrossfadeImage from "../components/CrossfadeImage";
import { blackFade } from "../fades";
import { button, colors, font, radius, spacing } from "../theme";
import { s, fs } from "../scale";
import { Lang, pickText, t, genreName, countryName, upcomingLabel } from "../i18n";
import type { SelectedPerson } from "./PersonScreen";
import LogoImage from "../components/LogoImage";
import EpisodeArtwork from "../components/EpisodeArtwork";
import PlayerSeasonPicker from "../components/PlayerSeasonPicker";
import { useFocusClamp } from "../useFocusClamp";
import { useProgressiveReveal } from "../useProgressiveReveal";
import { pushBackHandler } from "../backStack";
import { useAvailableOnly } from "../availability";
import { useContentLang } from "../contentLang";

// See playEpisode's own comment - a floor under how quickly the resolving spinner can disappear
// again, so a cached/instant fetch still leaves it on screen long enough to actually be seen.
const MIN_RESOLVE_MS = 200;
// Once one source has given its links, how much longer the start of a film waits for the other's.
const OTHER_SOURCE_GRACE_MS = 4000;
// How long a film whose link is already known waits for subtitles from the sources.
const SUBTITLES_WAIT_MS = 8000;

interface Props {
  movie: Movie;
  isFavorite: boolean;
  lang: Lang;
  onToggleFavorite: () => void;
  // In the watch history (App.tsx) - shows the "remove from watch history" button.
  onPlay: (source: { servers: StreamServer[]; movie: Movie; season?: Season; episode?: Episode }) => void;
  // Opened from Home's slider Play button: start the film as soon as its details have loaded.
  autoPlay?: boolean;
  onSelectPerson: (person: SelectedPerson) => void;
  onSelectMovie: (movie: Movie) => void;
  onBack: () => void;
  isEpisodeWatched: (movieId: string, seasonNumber: number, episodeNumber: number) => boolean;
  // "season:episode" of the episode last played for this series: the page opens on that season,
  // and down from the buttons lands on that episode.
  lastEpisode?: string;
  // True while the video player is on screen - this screen stays mounted underneath it (see
  // App.tsx's render tree); its own animations pause meanwhile.
  playerActive: boolean;
}

export default function MovieDetailsScreen({ movie: initialMovie, isFavorite, lang, onToggleFavorite, onPlay, autoPlay = false, onSelectPerson, onSelectMovie, onBack, isEpisodeWatched, lastEpisode, playerActive: covered }: Props) {
  const clang = useContentLang();
  // Home/Browse/Search only ever hand this screen the new backend's *summary* shape (no
  // titleAr/genres/cast/director yet - only its dedicated detail endpoint has those, see
  // fetchMovieDetail in api.ts). Shadowing the prop with local state of the same name means
  // every other `movie.x` reference below keeps working unchanged once the fuller detail
  // arrives, without threading a second variable through this whole file.
  const [movie, setMovie] = useState<Movie>(initialMovie);
  // Cast/crew and country only ever come from this detail fetch, never the summary the screen
  // opens with - the section below rendered nothing at all until it resolved, reading as cast/
  // crew being "slow to appear" (or missing) rather than "still loading," especially on a slow
  // connection. This drives a real loading placeholder in that gap instead of nothing.
  const [detailLoading, setDetailLoading] = useState(true);
  // True once the full detail has arrived (detailLoading also waits on the quality lookups).
  const [detailReady, setDetailReady] = useState(false);
  // Whether the Watch button should render at all for a movie (see its own render-site comment
  // for why series never gates on this) - starts from whatever the summary already knew
  // (instant, no flash for the common case), then gets a real answer once the detail fetch below
  // resolves.
  const [hasPlaybackSource, setHasPlaybackSource] = useState(initialMovie.type === "series" || !!initialMovie.hasPlayableStream);
  useEffect(() => {
    setMovie(initialMovie);
    setDetailLoading(true);
    setDetailReady(false);
    setHasPlaybackSource(initialMovie.type === "series" || !!initialMovie.hasPlayableStream);
    let cancelled = false;
    const detailPromise = initialMovie.type === "series"
      ? fetchShowDetail(initialMovie.id, initialMovie.playback, initialMovie.playbackSources)
      : fetchMovieDetail(initialMovie.id);
    detailPromise
      .then(async (full) => {
        if (cancelled) return;
        setMovie((prev) => ({ ...prev, ...full }));
        setDetailReady(true);
        if (full.type === "series") {
          rememberSeasonArt(full);
          return;
        }
        if (full.hasPlayableStream) {
          setHasPlaybackSource(true);
          return;
        }
        // The catalog itself has no stream on file yet - the same CEE/Cinemana matching
        // playMovie() already does lazily on an actual Play press (see its own comment there),
        // run here instead just to decide whether the Watch button should exist at all. Stays
        // hidden (the state above already started false) rather than flashing on and then off,
        // matching the fix already in place for a series briefly showing this same button.
        // The button shows as soon as either source matches - it used to wait for both, so a work
        // only one source carries (most Arabic ones) waited on the other source's whole search,
        // retries and spelling variants included, before the button appeared at all.
        const cinemanaLookup = findCinemanaMatch(full);
        const ceeLookup = findCeeMatch(full);
        const markIfFound = (match: unknown) => {
          if (match && !cancelled) setHasPlaybackSource(true);
        };
        cinemanaLookup.then(markIfFound, () => {});
        ceeLookup.then(markIfFound, () => {});
        const [cinemanaMatch, ceeMatch] = await Promise.all([cinemanaLookup, ceeLookup]);
        if (cancelled) return;
        setHasPlaybackSource(!!(cinemanaMatch || ceeMatch));
        // Nothing is stored in the catalog any more, so the resolution badge has to come from the
        // matched sources themselves: ask each for its video list and show the best one on offer.
        const results = await Promise.all(
          [cinemanaMatch, ceeMatch].map(async (source) => {
            try {
              if (!source) return null;
              if (source.provider === "cee" && source.ceeId) return await fetchCeeMoviePlayback(source.ceeId, source.kind);
              if (source.cinemanaId) return await fetchCinemanaMoviePlayback(source.cinemanaId, source.kind);
            } catch {
              // One source failing must not hide the other's resolution.
            }
            return null;
          })
        );
        const allServers = results.flatMap((result) => result?.servers ?? []);
        const best = bestQualityLabel(allServers);
        if (!cancelled && best) setMovie((prev) => ({ ...prev, quality: best }));
        // Same video lists carry the source's family-viewing marks - no extra request for the badge.
        if (!cancelled && allServers.some((server) => !!server.skips?.scenes.length)) {
          setMovie((prev) => ({ ...prev, hasFamilyFilter: true }));
        }
      })
      .catch((err) => console.error("[MovieDetailsScreen] fetchDetail failed:", err))
      .finally(() => {
        if (!cancelled) setDetailLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [initialMovie]);

  // Language versions of this work on the sources (see findSourceVersions) - e.g. the original with
  // subtitles and an Arabic dub. Looked up once the detail has loaded; the button to switch only
  // shows when there's more than one.
  const [versions, setVersions] = useState<SourceVersion[]>([]);
  const [versionIndex, setVersionIndex] = useState(0);
  const [switchingVersion, setSwitchingVersion] = useState(false);
  useEffect(() => {
    setVersions([]);
    setVersionIndex(0);
    if (detailLoading) return;
    let cancelled = false;
    // A moment after the page settles, not the instant it loads - the lookup runs a few source
    // searches, which shouldn't compete with the page's own images loading.
    // A failed lookup (a source search timed out) is tried again a few seconds later, up to twice.
    let timer: ReturnType<typeof setTimeout>;
    const lookup = (attempt: number) => {
      findSourceVersions(movie)
        .then((found) => {
          if (!cancelled) setVersions(found);
        })
        .catch(() => {
          if (!cancelled && attempt < 2) timer = setTimeout(() => lookup(attempt + 1), 5000);
        });
    };
    timer = setTimeout(() => lookup(0), 1000);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per title, after its detail loads
  }, [movie.id, detailLoading]);
  const switchVersion = async () => {
    if (versions.length < 2 || switchingVersion) return;
    const nextIndex = (versionIndex + 1) % versions.length;
    const version = versions[nextIndex];
    setVersionIndex(nextIndex);
    if (movie.type !== "series") {
      // Plays from this version's own source entries (sourcesFor prefers playbackSources) - the
      // catalog's own servers, if any, belong to no particular version, so they're dropped.
      setMovie((prev) => ({ ...prev, playbackSources: version.sources, servers: undefined }));
      return;
    }
    setSwitchingVersion(true);
    try {
      const full = await fetchShowDetail(movie.id, undefined, version.sources);
      setMovie((prev) => ({ ...prev, ...full, playbackSources: version.sources }));
      setActiveSeason(full.seasons?.[0]);
    } catch (err) {
      console.error("[MovieDetailsScreen] switching version failed:", err);
    } finally {
      setSwitchingVersion(false);
    }
  };
  const versionLabel = (v: SourceVersion) =>
    v.dubbed ? (lang === "ar" ? "مدبلج عربي" : "Arabic dub") : lang === "ar" ? "مترجم" : "Subtitled";

  const openPart = (part: Movie) => onSelectMovie(part);

  const isSeries = movie.type === "series" && (movie.seasons?.length ?? 0) > 0;
  const [lastSeasonNumber, lastEpisodeNumber] = (lastEpisode ?? "").split(":").map(Number);
  const initialSeason = (seasons?: Season[]) => seasons?.find((sn) => sn.number === lastSeasonNumber) ?? seasons?.[0];
  const [activeSeason, setActiveSeason] = useState<Season | undefined>(initialSeason(movie.seasons));
  // The initial `movie` prop is usually a summary (no seasons yet) - seasons only arrive once
  // fetchShowDetail resolves above. It can also be an old copy: a series saved in the Library keeps
  // the seasons it had the day it was saved, and the selected season used to stay that old object
  // after the fresh seasons arrived, so its episode row never showed the newer episodes. Whenever
  // the seasons change, the selected one is swapped for its fresh copy.
  useEffect(() => {
    if (!movie.seasons?.length) return;
    setActiveSeason((current) => (current && movie.seasons!.find((sn) => sn.number === current.number)) ?? initialSeason(movie.seasons));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [movie.seasons]);
  // The last-played episode's card, once mounted - where down from the buttons above goes.
  const [resumeEpisodeHandle, setResumeEpisodeHandle] = useState<number | null>(null);
  const resumeEpisodeNumber = activeSeason && activeSeason.number === lastSeasonNumber ? lastEpisodeNumber : undefined;
  const [resolvingEpisodeId, setResolvingEpisodeId] = useState<string | null>(null);
  const [allParts, setParts] = useState<Movie[]>([]);
  const parts = useAvailableOnly(allParts);
  const [resolvingMovie, setResolvingMovie] = useState(false);
  // The app previously had no way at all to look up a movie's other parts - it only ever had
  // the single Movie object the viewer tapped into, with nothing pointing at sibling entries
  // sharing the same collectionId. /api/movies/collection is a dedicated server-side lookup
  // for exactly that; this only runs when the movie is actually part of a series at all.
  useEffect(() => {
    setParts([]);
    if (!movie.collectionId) return;
    let cancelled = false;
    fetchCollection(movie.collectionId, movie.id)
      .then((items) => {
        if (!cancelled) setParts(items);
      })
      .catch((err) => console.error("[MovieDetailsScreen] fetchCollection failed:", err));
    return () => {
      cancelled = true;
    };
  }, [movie.collectionId, movie.id]);

  const scrollRef = useRef<any>(null);
  const episodeScrollRef = useRef<any>(null);
  // Only two positions this screen ever sits at now, not one per section - focus on the hero's
  // own buttons means the top of the screen, focus on *anything* below (cast, parts, seasons,
  // episodes) means the bottom, full stop. Moving focus card-to-card *within* the same row
  // re-fires this on every single left/right press, not just the first one entering that row,
  // so this tracks *which of the two* we last scrolled to and only moves when that actually
  // changes - immune to both animation timing and to re-firing for no reason.
  const lastScrollTarget = useRef<"top" | "bottom" | "cast" | null>(null);
  const [seasonButtonHandle, setSeasonButtonHandle] = useState<number | null>(null);
  const setSeasonButtonNode = useCallback((node: View | null) => {
    setSeasonButtonHandle(node ? findNodeHandle(node) ?? null : null);
  }, []);
  // The episode title/story under the cards stays hidden while focus is up on the hero's buttons:
  // it fades in once an episode card is focused, stays while moving on down to the cast, and fades
  // out again on the way back up. An Animated value, not state - toggling it re-renders nothing.
  const episodeInfoOpacity = useRef(new Animated.Value(0)).current;
  const scrollToTop = () => {
    if (movie.type === "series") Animated.timing(episodeInfoOpacity, { toValue: 0, duration: 150, useNativeDriver: true }).start();
    if (lastScrollTarget.current === "top") return;
    lastScrollTarget.current = "top";
    scrollRef.current?.scrollTo({ y: 0, animated: true });
  };
  // Where the film's cast row sits in the page, for scrollToCast.
  const bodyYRef = useRef(0);
  const castYRef = useRef(0);
  const scrollToCast = () => {
    if (!isSeries && parts.length === 0) return;
    if (lastScrollTarget.current === "cast") return;
    lastScrollTarget.current = "cast";
    scrollRef.current?.scrollTo({ y: Math.max(0, bodyYRef.current + castYRef.current - s(24)), animated: true });
  };
  const scrollToBottom = () => {
    // scrollEnabled only ever blocks the *viewer's own* touch/drag scrolling - it does nothing
    // to stop a programmatic .scrollToEnd() call like this one, which kept sliding a plain
    // movie's (no parts, no series) screen down anyway despite scrolling being turned off for
    // exactly that case below. Nothing calls this for such a movie in the first place (there's
    // no cast-focus handler wiring it up when there's nothing past the cast row), but guarding
    // here too means that stays true even if a future section starts calling it.
    if (!isSeries && parts.length === 0) return;
    if (lastScrollTarget.current === "bottom") return;
    lastScrollTarget.current = "bottom";
    scrollRef.current?.scrollToEnd({ animated: true });
  };

  // Pushed onto the shared backStack (see its own top comment) rather than calling
  // BackHandler.addEventListener directly - registered directly on this screen itself, not only
  // via App.tsx's own centralized fallback, since a handler living inside the actual mounted
  // component doesn't depend on App's own state (selectedMovie/playing) staying perfectly in sync
  // with what's really on screen at every instant, a real gap during this screen's own lazy-import
  // Suspense window. `onBack` is a stable reference from App.tsx (useCallback - see its own
  // comment there) so this effect isn't re-pushing on every unrelated App-level re-render either.
  // Both this and App's own fallback coexist safely: the stack's own "top always wins" rule means
  // this one (pushed by a child, after the parent's own effects in the same commit) always sits
  // above App's fallback whenever this screen is actually mounted - deterministic, not dependent
  // on native listener registration order.
  useEffect(() => {
    return pushBackHandler(() => {
      onBack();
      return true;
    }, "MovieDetailsScreen");
  }, [onBack]);

  // A season switch used to leave the episode row wherever its scroll position happened to
  // be from the *previous* season - if that was scrolled a few cards in, the new season's
  // first episode (which still needs the same leading-edge buffer as any other row's first
  // item) opened already past it, and the row read as clipped/misaligned against the sidebar
  // again despite the padding fix below actually being in place the whole time.
  useEffect(() => {
    episodeScrollRef.current?.scrollTo({ x: 0, animated: false });
  }, [activeSeason?.id]);

  // Watch is shown as soon as hasPlayableStream says so (known from the summary already, see
  // api.ts), which can be before the detail fetch that actually resolves `servers` has
  // finished. Falls back to a fresh fetch in that race instead of silently doing nothing.
  // Which sources to play from, best first. A title the admin pinned to specific entries tries those first: a movie
  // opened from Search arrives with playbackSources already filled by the automatic title matching (see
  // searchMovies), and preferring that over the pin made a manual link silently lose to a wrong/empty automatic
  // match. The other source's automatic match still follows as the fallback - a pin that turns out dead should
  // fall through to the second source rather than end playback.
  const sourcesFor = async (m: Movie) => {
    if (m.sourceLinks?.length) {
      const pinnedProviders = new Set(m.sourceLinks.map((link) => link.source));
      const found = (await Promise.all([findCinemanaMatch(m), findCeeMatch(m)])).filter((source): source is NonNullable<typeof source> => !!source);
      return [...found.filter((source) => pinnedProviders.has(source.provider)), ...found.filter((source) => !pinnedProviders.has(source.provider))];
    }
    if (m.playbackSources?.length) return m.playbackSources;
    const [cinemana, cee] = await Promise.all([findCinemanaMatch(m), findCeeMatch(m)]);
    // CEE mirrors Cinemana under the same entry numbers, so when only one of the two matched (the
    // other's search timed out or spells the title differently), the other is tried under the same
    // number too - an entry that isn't there just returns no videos.
    const cinemanaNb = cinemana?.cinemanaId?.replace(/^cinemana:/, "");
    const ceeNb = cee?.ceeId?.replace(/^cee:/, "");
    const mirroredCee: PlaybackMapping | null = !cee && cinemanaNb ? { provider: "cee", ceeId: `cee:${cinemanaNb}`, available: true } : null;
    const mirroredCinemana: PlaybackMapping | null = !cinemana && ceeNb ? { provider: "cinemana", cinemanaId: `cinemana:${ceeNb}`, available: true } : null;
    return [m.playback, cinemana ?? mirroredCinemana, cee ?? mirroredCee].filter((source): source is NonNullable<typeof source> => !!source);
  };
  const playMovie = async () => {
    if (resolvingMovie) return;
    if (movie.servers?.length) {
      setResolvingMovie(true);
      try {
        // The catalog's own `servers` can already be populated (admin-entered, or not yet
        // backfilled by the scheduled import job - see api.ts) while `subtitles` stays empty -
        // that combination used to play with no subtitles at all, silently, since this branch
        // never checked CEE/Cinemana once servers were already known. Same source lookup the
        // fully-discovered branch below already does, just for subtitles only this time - real
        // playback still uses the catalog's own servers, untouched.
        // Never at the film's expense: a failed lookup used to stop it from starting at all, and a
        // source that didn't answer held it back for up to a minute.
        const findSubtitles = async (): Promise<SubtitleTrack[] | undefined> => {
          const sources = await sourcesFor(movie);
          for (const source of sources) {
            const result = source.provider === "cee" && source.ceeId
              ? await fetchCeeMoviePlayback(source.ceeId, source.kind)
              : source.cinemanaId
                ? await fetchCinemanaMoviePlayback(source.cinemanaId, source.kind)
                : null;
            if (result?.subtitles.length) return result.subtitles;
          }
          return undefined;
        };
        const subtitles = movie.subtitles?.length
          ? movie.subtitles
          : (await Promise.race([
              findSubtitles().catch(() => undefined),
              new Promise<undefined>((resolve) => setTimeout(() => resolve(undefined), SUBTITLES_WAIT_MS)),
            ])) ?? movie.subtitles;
        onPlay({ servers: await pickBestServers(movie.servers), movie: { ...movie, subtitles } });
      } finally {
        setResolvingMovie(false);
      }
      return;
    }
    setResolvingMovie(true);
    try {
      const discovered = await sourcesFor(movie);
      // Every matched source is tried and merged, not just the first one with any servers at
      // all - a source that matched the title can still return servers whose actual files are
      // dead/never transcoded (the match succeeding says nothing about the video itself still
      // working), and stopping here used to mean a genuinely working link on a *second* source
      // never even got fetched. Reported as "this title is really on CEE and plays fine there,
      // but not in the app" - CEE would have been skipped entirely whenever Cinemana happened to
      // match first and return any servers, dead or not. pickBestServers below already probes
      // real reachability across whatever it's given, so handing it every source's servers
      // together (not just the first source's) is what actually lets it pick a working one
      // regardless of which source it came from.
      // Fetched side by side (a slow source no longer delays the other), one group per source in priority order.
      // Once one source has links the other gets a few seconds more, not its whole time limit. A pinned
      // title waits for both, since there the order between the sources is the admin's choice.
      const groups = await collectWithGrace(
        discovered.map(async (source) => {
          const result = source.provider === "cee" && source.ceeId
            ? await fetchCeeMoviePlayback(source.ceeId, source.kind)
            : source.cinemanaId
              ? await fetchCinemanaMoviePlayback(source.cinemanaId, source.kind)
              : { servers: [], subtitles: [] };
          return { source, ...result };
        }),
        (group) => group.servers.length > 0 && !movie.sourceLinks?.length,
        OTHER_SOURCE_GRACE_MS
      );
      const allServers: StreamServer[] = groups.flatMap((group) => group.servers);
      let mergedSubtitles: SubtitleTrack[] = movie.subtitles ?? [];
      for (const group of groups) {
        if (!mergedSubtitles.length && group.subtitles.length) mergedSubtitles = group.subtitles;
      }
      if (allServers.length) {
        // A pinned title keeps its sources in priority order - the pinned source's links first, then the other
        // source's, each group ranked on its own - so the player only moves on to the second source once every
        // link of the first has failed (it walks this list in order on each error). Unpinned titles keep the
        // old behavior: everything ranked together by quality.
        const ordered = movie.sourceLinks?.length
          ? (await Promise.all(groups.map((group) => pickBestServers(group.servers)))).flat()
          : await pickBestServers(allServers);
        onPlay({ servers: ordered, movie: { ...movie, subtitles: mergedSubtitles } });
        return;
      }
      const full = await fetchMovieDetail(movie.id);
      if (full.servers?.length) onPlay({ servers: await pickBestServers(full.servers), movie: full });
      else noticeCannotPlay(lang);
    } catch (err) {
      console.error("[MovieDetailsScreen] fetchMovieDetail failed on play:", err);
      noticeCannotPlay(lang);
    } finally {
      setResolvingMovie(false);
    }
  };

  // Home's slider Play button: once this film's details (and a playable source) are known, start
  // it exactly once. Nothing found: the page simply stays open, as a normal visit would.
  const autoPlayDone = useRef(false);
  useEffect(() => {
    if (!autoPlay || autoPlayDone.current || covered) return;
    if (movie.type === "series" || !detailReady || !hasPlaybackSource) return;
    autoPlayDone.current = true;
    playMovie();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- playMovie reads the current render's movie
  }, [autoPlay, covered, movie.type, detailReady, hasPlaybackSource]);

  // Episode stream links are resolved lazily on tap rather than preloaded for every episode of
  // every season up front (see fetchShowDetail's comment in api.ts) - hasPlayableStream (known
  // up front, cheap) gates whether there's anything to resolve at all.
  //
  // A cached/already-warm fetchEpisodePlayback can resolve within the same tick React would
  // otherwise use to actually paint the resolvingEpisodeId spinner - the press just cut straight
  // to the player with no visible feedback that anything happened in between, reported as
  // episodes "disappearing immediately." Racing the real fetch against a floor delay guarantees
  // the spinner gets at least this long on screen without slowing down a genuinely slow fetch
  // (Promise.all waits for whichever of the two takes longer).
  const playEpisode = async (ep: Episode) => {
    if (!ep.hasPlayableStream || resolvingEpisodeId) return;
    setResolvingEpisodeId(ep.id);
    try {
      const [{ servers, subtitles }] = await Promise.all([
        fetchEpisodePlayback(ep.id, ep.cinemanaId, ep.ceeId),
        new Promise<void>((resolve) => setTimeout(() => resolve(), MIN_RESOLVE_MS)),
      ]);
      if (servers.length) {
        onPlay({
          servers: await pickBestServers(servers),
          movie,
          season: activeSeason,
          episode: { ...ep, servers, subtitles },
        });
      } else {
        noticeCannotPlay(lang);
      }
    } catch (err) {
      console.error("[MovieDetailsScreen] fetchEpisodePlayback failed:", err);
      noticeCannotPlay(lang);
    } finally {
      setResolvingEpisodeId(null);
    }
  };

  // Stable identities for the memoized episode rail below - playEpisode/scrollToBottom are recreated
  // every render, which would defeat React.memo on every card if passed straight through.
  const playEpisodeRef = useRef(playEpisode);
  playEpisodeRef.current = playEpisode;
  const stablePlayEpisode = useCallback((ep: Episode) => playEpisodeRef.current(ep), []);
  const scrollToBottomRef = useRef(scrollToBottom);
  scrollToBottomRef.current = scrollToBottom;
  const stableScrollToBottom = useCallback(() => scrollToBottomRef.current(), []);

  // Director/writer used to be fetched and stored on every import (directorPhotoUrl/
  // writerPhotoUrl) but never actually rendered anywhere in this app - added to the front of
  // the same row cast members already appear in, with "Director"/"Writer" standing in for the
  // role text a cast member's own character name normally occupies there.
  const seasonPeople = movie.type === "series" && activeSeason?.castMembers?.length ? activeSeason : undefined;
  const crewAndCast: {
    id: string;
    name: string;
    role?: string;
    photoUrl?: string;
    birthday?: string;
    deathday?: string;
    placeOfBirth?: string;
    biography?: string;
    biographyAr?: string;
  }[] = [
    // A series shows the picked season's own people when that season has them (v273).
    ...(seasonPeople?.director ? [{ ...seasonPeople.director, role: lang === "ar" ? "مخرج" : "Director" }] : []),
    ...(seasonPeople?.writer ? [{ ...seasonPeople.writer, role: lang === "ar" ? "كاتب" : "Writer" }] : []),
    ...(!seasonPeople && movie.director ? [{ ...movie.director, role: lang === "ar" ? "مخرج" : "Director" }] : []),
    ...(!seasonPeople && movie.writer ? [{ ...movie.writer, role: lang === "ar" ? "كاتب" : "Writer" }] : []),
    // Shows only - TMDB has no show-level director/writer credit, so both above are always
    // absent for a series; this is the real populated show-level credit (see api.ts's own
    // ShowDetailDto.creator comment).
    ...(movie.creator ? [{ ...movie.creator, role: lang === "ar" ? "مبدع المسلسل" : "Creator" }] : []),
    ...(seasonPeople?.castMembers ?? movie.castMembers ?? []).slice(0, 12),
  ];

  // Reaching the end of any one of these horizontal rows used to fall through to Android's own
  // nearest-neighbor guess, which could land on an item in a *different* row - explicitly
  // self-referencing the first/last item's nextFocusLeft/Right (see useFocusClamp) makes that
  // direction a no-op there instead, so only up/down ever actually leaves a row.
  const castCount = crewAndCast.length;
  const castClamp = useFocusClamp(castCount);
  const partsClamp = useFocusClamp(parts.length);
  const episodesClamp = useFocusClamp(activeSeason?.episodes.length ?? 0);
  // See useProgressiveReveal's own comment - same "don't fire every row's images in one burst"
  // fix as Home's rails, just applied to this screen's own longer rows (a season can easily run
  // past 20 episodes).
  const visibleCastImages = useProgressiveReveal(castCount);
  const visiblePartsImages = useProgressiveReveal(parts.length);
  const visibleEpisodeImages = useProgressiveReveal(activeSeason?.episodes.length ?? 0);

  // Nothing below the cast row to scroll to at all for a plain movie with no parts - locking
  // scrolling off entirely here (rather than just leaving it technically scrollable over a
  // screen's worth of empty space) is what makes the screen actually read as a single fixed
  // page instead of one that merely happens not to need scrolling yet.
  const canScroll = isSeries || parts.length > 0;

  // The down-arrow hint (seasons/episodes, or other parts, below the fold) is static now. It used to
  // blink in a loop, which made the TV redraw that part of the big banner on every frame for as long
  // as the page stayed open - only on scrollable pages (films with parts, series), exactly where
  // moving between the buttons was reported as slow.

  const castBlock = (
    <>
    {movie.type !== "series" && detailLoading && !crewAndCast.length ? (
      <>
        <View style={[styles.divider, movie.type === "series" && styles.dividerAfterEpisodes]} />
        <View style={styles.castSection}>
          <View style={styles.sectionLabelRow}>
            <Users size={s(16)} color={colors.textMuted} />
            <Text style={styles.sectionLabel}>{lang === "ar" ? "طاقم وصناع العمل" : "Cast & Crew"}</Text>
          </View>
          <View style={[styles.castRow, styles.castSkeletonRow]} pointerEvents="none">
            {[0, 1, 2, 3, 4].map((i) => (
              <View key={i} style={styles.castSkeletonItem}>
                <View style={styles.castSkeletonAvatar} />
                <View style={styles.castSkeletonLine} />
              </View>
            ))}
          </View>
        </View>
      </>
    ) : null}
    {!!crewAndCast.length && (
      <>
        <View style={[styles.divider, movie.type === "series" && styles.dividerAfterEpisodes]} />
        <View style={styles.castSection}>
          <View style={styles.sectionLabelRow}>
            <Users size={s(16)} color={colors.textMuted} />
            <Text style={styles.sectionLabel}>{lang === "ar" ? "طاقم وصناع العمل" : "Cast & Crew"}</Text>
          </View>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.castRow}>
            {crewAndCast.map((c, i) => (
              <Focusable
                key={`${c.name}-${i}`}
                ref={castClamp.setRef(i)}
                nextFocusLeft={i === 0 ? castClamp.clampLeft() : undefined}
                nextFocusRight={i === castCount - 1 ? castClamp.clampRight() : undefined}
                scaleTo={1.06}
                onPress={() =>
                  onSelectPerson({
                    id: c.id,
                    name: c.name,
                    role: c.role,
                    photoUrl: c.photoUrl,
                    birthday: c.birthday,
                    deathday: c.deathday,
                    placeOfBirth: c.placeOfBirth,
                    biography: c.biography,
                    biographyAr: c.biographyAr,
                  })
                }
                onFocusChange={(f) => f && (movie.type === "series" ? scrollToBottom() : scrollToCast())}
              >
                {(focused: boolean) => (
                  <View style={styles.castItem}>
                    <View>
                    <FocusRing visible={focused} radius={s(12)} />
                    <View style={styles.castAvatar}>
                      {c.photoUrl && i < visibleCastImages ? (
                        <Image source={{ uri: posterUrl(c.photoUrl, "w185") }} style={styles.castAvatarImg} fadeDuration={0} />
                      ) : (
                        <View style={styles.castAvatarPlaceholder}>
                          <Text style={styles.castAvatarInitial}>{c.name?.[0] ?? "?"}</Text>
                        </View>
                      )}
                    </View>
                    </View>
                    <Text numberOfLines={1} style={styles.castName}>{c.name}</Text>
                    {!!c.role && <Text numberOfLines={1} style={styles.castRole}>{c.role}</Text>}
                  </View>
                )}
              </Focusable>
            ))}
          </ScrollView>
        </View>
      </>
    )}
    </>
  );

  return (
    <ScrollView
      ref={scrollRef}
      style={styles.root}
      contentContainerStyle={[styles.content, isSeries && styles.seriesContent]}
      scrollEnabled={canScroll}
      // The page scrolls itself (scrollToTop/scrollToBottom on focus). Android's own
      // scroll-to-focused-child on top of that ran on every single move along the cast row of a
      // film with parts (the only film pages that scroll) - what made that row slow to move along.
      // Films only - a series page relies on it to keep the episode row and the cast in view.
      scrollsChildToFocus={movie.type === "series"}
    >
      <View style={[styles.hero, movie.type === "series" && styles.heroSeries]}>
        {/* Same fix as HomeScreen's own hero backdrop (see its comment): a plain absoluteFill
            Image with the default "cover" resizeMode centers its crop, which - for a backdrop
            shorter (in its own 16:9) than `hero`'s own box - crops evenly off both the top and
            bottom. That reads as "cropped from the top" because that's the half that actually
            loses key art/faces; the bottom half is normally just gradient/empty space anyway.
            Sizing the image to its real 16:9 aspect ratio and pinning it to top:0 means any
            excess height only ever comes off the bottom (clipped by `hero`'s own overflow:hidden
            below) instead of the top edge ever moving. */}
        {/* While the player (or the artist page) covers this page, its big pictures are let go -
            they stayed decoded in memory for the whole film, part of what the TV's memory killer
            ended the app over mid-playback. The page itself stays built, so leaving the player
            is as quick as before; the pictures reload from the disk cache. */}
        {/* A series shows the picked season's own landscape picture and poster when it has them -
            changing season crossfades to them (v274). */}
        <CrossfadeImage
          uri={covered ? undefined : posterUrl(activeSeason?.backdrop || movie.backdrop || movie.poster, "w1280")}
          style={styles.heroBackdrop}
        />
        {/* The slider's look (v272): the picture stays clear, with a light shade only on the text's
            side and at the bottom, where it melts into the page (was a dark veil over all of it). */}
        <LinearGradient colors={SIDE_SHADE.colors} locations={SIDE_SHADE.locations} start={{ x: 0, y: 0.5 }} end={{ x: 1, y: 0.5 }} style={StyleSheet.absoluteFill} />
        <LinearGradient colors={BOTTOM_SHADE.colors} locations={BOTTOM_SHADE.locations} style={StyleSheet.absoluteFill} />

        <CrossfadeImage
          uri={covered ? undefined : posterUrl(activeSeason?.poster || movie.poster || movie.backdrop, "w780")}
          style={[styles.poster, movie.type === "series" && styles.posterSeries]}
          radius={s(12)}
        />

        <View style={[styles.infoCol, movie.type === "series" && styles.infoColSeries]}>
          {movie.logoUrl || movie.titleLogo ? (
            <LogoImage uri={posterUrl(movie.logoUrl || movie.titleLogo, "w780")} height={s(95)} maxWidth={s(460)} style={styles.titleLogo} />
          ) : (
            <Text style={styles.title} numberOfLines={2}>{pickText(movie.titleAr, movie.titleEn, clang)}</Text>
          )}

          <View style={styles.metaRow}>
            {/* Only the trailer is out yet (the sources list it as "... - قريباً"). */}
            {!!movie.comingSoon && <ComingSoonBadge lang={lang} />}
            {!!movie.ageRating && (
              <View style={styles.ageBadge}>
                <Text style={styles.ageBadgeText}>{movie.ageRating}</Text>
              </View>
            )}
            {/* The source marks scenes it skips for family viewing - a plain scissors beside the age rating. */}
            {!!movie.hasFamilyFilter && (
              <View style={styles.familyBadge}>
                <Scissors size={s(15)} color="#fff" strokeWidth={2.4} />
              </View>
            )}
            {!!movie.quality && (
              <View style={styles.qualityBadge}>
                <Text style={styles.qualityBadgeText}>{movie.quality}</Text>
              </View>
            )}

            {/* Same round accent badge as MovieCard's own partBadge (a franchise entry's card
                elsewhere in the app), just shown here too since this hero has no poster-corner
                overlay of its own to put it on. */}
            {!!movie.partNumber && (
              <View style={styles.partBadgeHero}>
                <Text style={styles.partBadgeHeroText}>{movie.partNumber}</Text>
              </View>
            )}
            <Text style={styles.meta}>{movie.type === "series" ? t("series", lang) : t("movies", lang)}</Text>
            {!!movie.genres?.length && <Text style={styles.meta}>{movie.genres.map((g) => genreName(g, lang)).join(" • ")}</Text>}
            {!!movie.country && <Text style={styles.meta}>{countryName(movie.country, lang)}</Text>}
          </View>

          <Text numberOfLines={2} style={styles.story}>{pickText(movie.storyAr, movie.storyEn, clang)}</Text>

          <View style={styles.factsRow}>
            {!!movie.duration && <Text style={styles.factMeta}>{movie.duration}</Text>}
            <View style={styles.imdbBadge}>
              <Text style={styles.imdbBadgeText}>IMDb</Text>
            </View>
            <Text style={styles.factRating}>{movie.rating}</Text>
            <Text style={styles.factMeta}>{movie.year}</Text>
            {isSeries && <Text style={styles.factMeta}>{seasonCountLabel(movie.seasons!.length, lang)}</Text>}
          </View>

          <View style={styles.buttonsRow}>
            {/* Watch always gets initial focus whenever it's rendered at all. Gated on
                movie.type directly, not the shared `isSeries` (which also requires seasons to
                have already loaded) - using `isSeries` here let a real series briefly render this
                movie-style Watch button on first open, before its own fetchShowDetail had
                resolved seasons, then yank it away the instant seasons arrived - reported as "a
                Play button shows then disappears" on the details screen. movie.type is already
                known from the very first render, series or not, so this button now never
                flashes on for a series in the first place. */}
            {/* Gated on hasPlaybackSource (see its own state comment above), not just movie.type -
                per explicit follow-up request, a movie with no stream from any source (catalog,
                Cinemana, or Cee) no longer shows a Watch button that would just fail when pressed.
                The catalog-only signal (hasPlayableStream) is trusted immediately when it's true;
                only when it's false does this wait on the same Cinemana/Cee lookup playMovie()
                already does lazily on a Play press, run once here up front instead purely to
                decide this button's visibility. */}
            {movie.type !== "series" && hasPlaybackSource && (
              <DetailButton
                // Picking the best server (see playMovie/pickBestServers) now genuinely takes a
                // moment even for an already-loaded movie (a probe request per server, up to ~4s
                // each) - this used to open the player instantly, so silently doing the same
                // thing here would read as the button not responding at all for however long the
                // probes take.
                label={resolvingMovie ? (lang === "ar" ? "جارٍ التحضير..." : "Preparing...") : t(movie.comingSoon ? "watchTrailer" : "watchNow", lang)}
                Icon={Play}
                iconFill
                filled
                // Never while another screen covers this one (the artist page, the player): a covered page
                // asking for focus as its data arrives took it away from the screen actually showing.
                hasTVPreferredFocus={!covered}
                onPress={playMovie}
                onFocusChange={(f) => f && scrollToTop()}
              />
            )}
            {isSeries && (
              <SeasonStepper
                buttonRef={setSeasonButtonNode}
                nextFocusDown={resumeEpisodeHandle ?? undefined}
                seasons={movie.seasons!}
                active={activeSeason}
                onChange={setActiveSeason}
                lang={lang}
                hasTVPreferredFocus={!covered}
                onFocusChange={(f) => f && scrollToTop()}
              />
            )}
            <DetailButton
              label={isFavorite ? t("removeFromFavorites", lang) : t("addToFavorites", lang)}
              // v257: "+" to save, a tick once saved - the same mark as Home's slider.
              Icon={isFavorite ? Check : Plus}
              iconOnly
              onPress={onToggleFavorite}
              nextFocusDown={isSeries ? resumeEpisodeHandle ?? undefined : undefined}
              // Whenever Watch itself doesn't render (a series, or now also a movie with no
              // playback source anywhere - see hasPlaybackSource above), this is the only button
              // in the row, so it has to be the one that picks up initial TV focus instead -
              // otherwise nothing here is focused at all on first open.
              // A series hands initial focus to the season button once its seasons have loaded.
              hasTVPreferredFocus={!covered && (movie.type === "series" ? !isSeries : !hasPlaybackSource)}
              onFocusChange={(f) => f && scrollToTop()}
            />
            {versions.length > 1 && (
              <DetailButton
                label={
                  switchingVersion
                    ? lang === "ar" ? "جارٍ التحميل..." : "Loading..."
                    : versionLabel(versions[versionIndex])
                }
                Icon={Languages}
                onPress={switchVersion}
                onFocusChange={(f) => f && scrollToTop()}
              />
            )}
          </View>
        </View>

      </View>

      <View style={styles.body} onLayout={(e) => (bodyYRef.current = e.nativeEvent.layout.y)}>
        {movie.type !== "series" && (
          <View onLayout={(e) => (castYRef.current = e.nativeEvent.layout.y)}>{castBlock}</View>
        )}

        {/* Below cast, not above it - per explicit request. */}
        {parts.length > 0 && (
          <>
            <View style={styles.fullWidthDivider} />
            <View style={styles.partsSection}>
              <View style={styles.sectionLabelRow}>
                <Text style={styles.sectionLabel}>{lang === "ar" ? "أجزاء أخرى من هذا العمل" : "Other Parts"}</Text>
              </View>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.castRow}>
                {parts.map((p, i) => (
                  <MovieCard
                    key={p.id}
                    ref={partsClamp.setRef(i)}
                    nextFocusLeft={i === 0 ? partsClamp.clampLeft() : undefined}
                    nextFocusRight={i === parts.length - 1 ? partsClamp.clampRight() : undefined}
                    movie={p}
                    lang={lang}
                    showImage={i < visiblePartsImages}
                    onSelect={openPart}
                    onFocusChange={(f) => f && scrollToBottom()}
                  />
                ))}
              </ScrollView>
            </View>
          </>
        )}

        {/* A series' episodes load in where the cast placeholder used to show - so the loading
            placeholder is shaped like the episode row that's about to appear there. */}
        {movie.type === "series" && !isSeries && detailLoading && (
          <View style={[styles.seasons, styles.episodeList, styles.episodeSkeletonRow]} pointerEvents="none">
            {[0, 1, 2, 3].map((i) => (
              <View key={i} style={styles.episodeSkeletonCard} />
            ))}
          </View>
        )}
        {isSeries && (
          <View style={styles.seasons}>
            {activeSeason && activeSeason.episodes.length === 0 ? (
              <View style={styles.emptySeasonBox}>
                <Text style={styles.emptySeasonText}>
                  {upcomingLabel(activeSeason.airDate, lang, "season") ?? (lang === "ar" ? "لا توجد حلقات بعد" : "No episodes yet")}
                </Text>
              </View>
            ) : (
              activeSeason && (
                // A separate memoized component: focus moving between episodes updates only this
                // rail's own state (the shared title/story block) - it used to be state on this whole
                // screen, so every single D-pad step re-rendered the hero, the cast row and every
                // episode card of a long series.
                <EpisodeRail
                  season={activeSeason}
                  movieId={movie.id}
                  backdrop={movie.backdrop}
                  poster={movie.poster}
                  lang={lang}
                  resolvingEpisodeId={resolvingEpisodeId}
                  clamp={episodesClamp}
                  scrollRef={episodeScrollRef}
                  visibleImages={covered ? 0 : visibleEpisodeImages}
                  onPlayEpisode={stablePlayEpisode}
                  onFocusScroll={stableScrollToBottom}
                  isEpisodeWatched={isEpisodeWatched}
                  infoOpacity={episodeInfoOpacity}
                  seasonButtonHandle={seasonButtonHandle}
                  resumeEpisodeNumber={resumeEpisodeNumber}
                  onResumeHandle={setResumeEpisodeHandle}
                />
              )
            )}
          </View>
        )}
        {/* A series: cast last, just above the bottom of the screen, under the episodes. */}
        {movie.type === "series" && castBlock}
      </View>
    </ScrollView>
  );
}

// One season's episode cards plus the single shared title/story block under them. Owns its own
// "which episode has focus" state so a focus change re-renders only this rail, and each card is
// memoized so the ones whose props didn't change are skipped outright.
const EPISODE_BATCH = 24;
const EPISODE_LOOKAHEAD = 10;

const EpisodeRail = React.memo(function EpisodeRail({
  season,
  movieId,
  backdrop,
  poster,
  lang,
  resolvingEpisodeId,
  clamp,
  scrollRef,
  visibleImages,
  onPlayEpisode,
  onFocusScroll,
  isEpisodeWatched,
  infoOpacity,
  seasonButtonHandle,
  resumeEpisodeNumber,
  onResumeHandle,
}: {
  season: Season;
  movieId: string;
  backdrop?: string;
  poster?: string;
  lang: Lang;
  resolvingEpisodeId: string | null;
  clamp: ReturnType<typeof useFocusClamp>;
  scrollRef: React.RefObject<any>;
  visibleImages: number;
  onPlayEpisode: (ep: Episode) => void;
  onFocusScroll: () => void;
  isEpisodeWatched: (movieId: string, seasonNumber: number, episodeNumber: number) => boolean;
  infoOpacity: Animated.Value;
  // The season button's native handle - up from any episode card goes there.
  seasonButtonHandle: number | null;
  // The episode last played, when it is in this season: its card is reported up (see onResumeHandle)
  // so down from the buttons above lands on it.
  resumeEpisodeNumber?: number;
  onResumeHandle: (handle: number | null) => void;
}) {
  const clang = useContentLang();
  const resumeIndex = resumeEpisodeNumber == null ? -1 : season.episodes.findIndex((e) => e.number === resumeEpisodeNumber);
  const startEpisodeId = (resumeIndex >= 0 ? season.episodes[resumeIndex] : season.episodes[0])?.id ?? null;
  const [focusedEpisodeId, setFocusedEpisodeId] = useState<string | null>(startEpisodeId);
  useEffect(() => {
    setFocusedEpisodeId(startEpisodeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, season.episodes]);
  useEffect(() => {
    if (resumeIndex < 0) onResumeHandle(null);
  }, [resumeIndex, onResumeHandle]);
  const resumeSetRef = useCallback(
    (node: View | null) => {
      clamp.setRef(resumeIndex)(node);
      onResumeHandle(node ? findNodeHandle(node) ?? null : null);
    },
    [clamp, resumeIndex, onResumeHandle]
  );
  const count = season.episodes.length;
  const countRef = useRef(count);
  countRef.current = count;
  // A season can have hundreds of episodes (long Turkish series) - mounting every card at once is what
  // made switching seasons slow. Only the first batch mounts; more are added as focus nears the end of
  // what is mounted (well ahead of it, so the next card always already exists for the focus search).
  // At least up to the last-played episode (and a few past it), so its card exists to land on.
  const firstBatch = Math.min(count, Math.max(EPISODE_BATCH, resumeIndex + EPISODE_LOOKAHEAD + 1));
  const [renderCount, setRenderCount] = useState(firstBatch);
  const renderCountRef = useRef(renderCount);
  renderCountRef.current = renderCount;
  useEffect(() => {
    setRenderCount(firstBatch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.id, season.episodes.length]);

  const handleFocus = useCallback(
    (ep: Episode, index: number) => {
      onFocusScroll();
      Animated.timing(infoOpacity, { toValue: 1, duration: 200, useNativeDriver: true }).start();
      setFocusedEpisodeId(ep.id);
      if (index >= renderCountRef.current - EPISODE_LOOKAHEAD) {
        setRenderCount((c) => Math.min(countRef.current, c + EPISODE_BATCH));
      }
      // Reaching the first/last card via left/right relies on Android's own "bring the focused view
      // into the viewport" auto-scroll, which only guarantees the card itself is visible, not the
      // padding this row reserves around it - an explicit scrollTo/scrollToEnd overrides that with a
      // target that includes the full padding.
      if (index === 0) scrollRef.current?.scrollTo({ x: 0, animated: true });
      else if (index === countRef.current - 1) scrollRef.current?.scrollToEnd({ animated: true });
    },
    [onFocusScroll, scrollRef, infoOpacity]
  );

  const shownEpisode = season.episodes.find((e) => e.id === focusedEpisodeId) ?? season.episodes[0];
  const seasonYear = season.airDate ? new Date(season.airDate).getUTCFullYear() : null;

  return (
    <>
      <ScrollView ref={scrollRef} horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.episodeList}>
        {season.episodes.slice(0, renderCount).map((ep, i) => (
          <EpisodeCard
            key={ep.id}
            ep={ep}
            index={i}
            lang={lang}
            watched={isEpisodeWatched(movieId, season.number, ep.number)}
            showImage={i < visibleImages}
            resolving={resolvingEpisodeId === ep.id}
            backdrop={backdrop}
            poster={poster}
            setRef={i === resumeIndex ? resumeSetRef : clamp.setRef(i)}
            nextFocusLeft={i === 0 ? clamp.clampLeft() : undefined}
            nextFocusRight={i === count - 1 ? clamp.clampRight() : undefined}
            nextFocusUp={seasonButtonHandle ?? undefined}
            onPlay={onPlayEpisode}
            onFocusEpisode={handleFocus}
          />
        ))}
      </ScrollView>
      {/* A fixed height (fits the longest possible block: fact line, one-line title, three-line
          story), always laid out even while hidden - so a short or missing description never
          shifts the cast below it. */}
      <Animated.View style={[styles.episodeInfoBlock, { opacity: infoOpacity }]}>
      {!!shownEpisode && (
        <>
          {/* Season number now sits right beside the year, per explicit request - one combined
              fact line instead of the year standing alone with nothing to place it in the show. */}
          {(!!seasonYear || !!season.number) && (
            <Text style={styles.episodeInfoYear}>
              {[seasonYear, lang === "ar" ? `الموسم ${season.number}` : `Season ${season.number}`].filter(Boolean).join(" • ")}
            </Text>
          )}
          <Text numberOfLines={1} style={styles.episodeInfoTitle}>
            {pickText(shownEpisode.titleAr, shownEpisode.titleEn, clang)}
          </Text>
          {!!(shownEpisode.storyAr || shownEpisode.storyEn) && (
            <Text numberOfLines={3} style={styles.episodeInfoStory}>
              {pickText(shownEpisode.storyAr, shownEpisode.storyEn, clang)}
            </Text>
          )}
        </>
      )}
      </Animated.View>
    </>
  );
});

const EpisodeCard = React.memo(function EpisodeCard({
  ep,
  index,
  lang,
  watched,
  showImage,
  resolving,
  backdrop,
  poster,
  setRef,
  nextFocusLeft,
  nextFocusRight,
  nextFocusUp,
  onPlay,
  onFocusEpisode,
}: {
  ep: Episode;
  index: number;
  lang: Lang;
  watched: boolean;
  showImage: boolean;
  resolving: boolean;
  backdrop?: string;
  poster?: string;
  setRef: (node: View | null) => void;
  nextFocusLeft?: number;
  nextFocusRight?: number;
  nextFocusUp?: number;
  onPlay: (ep: Episode) => void;
  onFocusEpisode: (ep: Episode, index: number) => void;
}) {
  const handlePress = useCallback(() => onPlay(ep), [onPlay, ep]);
  const handleFocusChange = useCallback(
    (f: boolean) => {
      if (f) onFocusEpisode(ep, index);
    },
    [onFocusEpisode, ep, index]
  );
  return (
    <Focusable
      ref={setRef}
      nextFocusLeft={nextFocusLeft}
      nextFocusRight={nextFocusRight}
      nextFocusUp={nextFocusUp}
      onPress={handlePress}
      // No scale: scaling a card whose image is clipped to rounded corners showed the edges
      // cropping while moving between episodes on some devices. The border alone marks focus.
      scaleTo={1}
      focusRadius={s(10)}
      onFocusChange={handleFocusChange}
    >
      {(focused: boolean) => (
        <View>
        <FocusRing visible={focused} radius={s(10)} />
        <View style={styles.episodeCard}>
          <View style={styles.episodeThumbBox}>
            {showImage && <EpisodeArtwork thumbnail={ep.thumbnail} backdrop={backdrop} poster={poster} />}
            <View style={styles.episodeNumberBadge}>
              <Text style={styles.episodeNumberText}>{ep.number}</Text>
            </View>
            {watched && (
              <View style={styles.episodeWatchedBadge}>
                <Check size={s(13)} color="#000" strokeWidth={3.5} />
              </View>
            )}
            {!!ep.duration && (
              <View style={styles.episodeDurationBadge}>
                <Text style={styles.episodeDurationText}>{ep.duration}</Text>
              </View>
            )}
            {!ep.hasPlayableStream && (
              <View style={styles.episodeComingSoonBadge}>
                <Text style={styles.episodeComingSoonText}>
                  {upcomingLabel(ep.airDate, lang) ?? (lang === "ar" ? "قريبًا" : "Coming Soon")}
                </Text>
              </View>
            )}
            {/* Shown on focus, but also - regardless of focus - while this exact episode is mid-resolve. */}
            {(focused || resolving) && ep.hasPlayableStream && (
              <View style={styles.episodePlayOverlay}>
                {resolving ? <ActivityIndicator color="#fff" /> : <Play size={s(26)} color="#fff" fill="#fff" />}
              </View>
            )}
          </View>
        </View>
        </View>
      )}
    </Focusable>
  );
});

// The season picker, in the hero's button row (was a row of season chips above the episodes): one
// button showing the current season, shaped like the Movies/Series filter steppers. OK activates it
// - it grows, and up/down then switch the season right away (the episode row follows); OK again,
// left/right, or leaving it deactivates. While it isn't active, D-pad navigation is left entirely
// to Android, so moving between the hero's buttons works as usual.
function seasonCountLabel(n: number, lang: Lang): string {
  if (lang !== "ar") return `${n} ${n === 1 ? "Season" : "Seasons"}`;
  if (n === 1) return "موسم واحد";
  if (n === 2) return "موسمان";
  return n <= 10 ? `${n} مواسم` : `${n} موسماً`;
}

function SeasonStepper({
  buttonRef,
  seasons,
  active,
  onChange,
  lang,
  onFocusChange,
  hasTVPreferredFocus,
  nextFocusDown,
}: {
  nextFocusDown?: number;
  buttonRef?: (node: View | null) => void;
  seasons: Season[];
  active?: Season;
  onChange: (season: Season) => void;
  lang: Lang;
  onFocusChange?: (focused: boolean) => void;
  hasTVPreferredFocus?: boolean;
}) {
  const [activated, setActivated] = useState(false);
  // v275: up/down only move the button's own label (a cheap re-render of this button); the page
  // follows - new pictures, episodes and cast - once the presses stop for a moment, as a
  // low-priority update. Switching the whole page on every press made fast stepping stutter.
  const activeIndex = Math.max(0, seasons.findIndex((sn) => sn.id === active?.id));
  const [pick, setPick] = useState(activeIndex);
  useEffect(() => setPick(activeIndex), [activeIndex]);
  const stateRef = useRef({ seasons, onChange, pick });
  stateRef.current = { seasons, onChange, pick };
  const commitTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commit = useCallback((index: number) => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
    commitTimer.current = null;
    const { seasons: list, onChange: change } = stateRef.current;
    if (list[index]) startTransition(() => change(list[index]));
  }, []);
  useEffect(() => () => {
    if (commitTimer.current) clearTimeout(commitTimer.current);
  }, []);
  useEffect(() => {
    if (!activated) return;
    const { KeyEventBridge } = NativeModules;
    KeyEventBridge?.setDpadNavActive(true);
    const emitter = new NativeEventEmitter(KeyEventBridge);
    const sub = emitter.addListener("onNavKey", (event: any) => {
      const { direction, action } = event as { direction: "up" | "down" | "left" | "right"; action: "down" | "up" };
      if (action !== "down") return;
      const { seasons: list, pick: i } = stateRef.current;
      let next = i;
      if (direction === "up") next = Math.max(0, i - 1);
      else if (direction === "down") next = Math.min(list.length - 1, i + 1);
      else {
        setActivated(false);
        return;
      }
      if (next === i) return;
      stateRef.current.pick = next;
      setPick(next);
      if (commitTimer.current) clearTimeout(commitTimer.current);
      commitTimer.current = setTimeout(() => commit(next), 320);
    });
    return () => {
      sub.remove();
      KeyEventBridge?.setDpadNavActive(false);
      // Leaving the button with a pick still pending applies it right away.
      if (commitTimer.current) commit(stateRef.current.pick);
    };
  }, [activated, commit]);
  return (
    <Focusable
      ref={buttonRef}
      nextFocusDown={nextFocusDown}
      onPress={() => setActivated((on) => !on)}
      onFocusChange={(f) => {
        if (!f) setActivated(false);
        onFocusChange?.(f);
      }}
      scaleTo={1}
      hasTVPreferredFocus={hasTVPreferredFocus}
    >
      {/* v265: the player's season button (season flips inside it, arrows inside, counter while
          active) - the same look in both places. */}
      {(focused: boolean) => (
        <PlayerSeasonPicker
          season={seasons[pick] ?? active ?? seasons[0]}
          seasons={seasons}
          pickIndex={pick}
          lang={lang}
          focused={focused}
          open={activated}
          height={s(48)}
        />
      )}
    </Focusable>
  );
}

function DetailButton({
  label,
  Icon,
  onPress,
  filled,
  active,
  iconFill,
  hasTVPreferredFocus,
  onFocusChange,
  iconOnly,
  nextFocusDown,
}: {
  nextFocusDown?: number;
  label: string;
  Icon: typeof Play;
  // Just the icon, no text (Watch later, per request) - a compact square-ish pill.
  iconOnly?: boolean;
  onPress: () => void;
  filled?: boolean;
  active?: boolean;
  iconFill?: boolean;
  hasTVPreferredFocus?: boolean;
  onFocusChange?: (focused: boolean) => void;
}) {
  return (
    <Focusable
      onPress={onPress}
      onFocusChange={onFocusChange}
      hasTVPreferredFocus={hasTVPreferredFocus}
      nextFocusDown={nextFocusDown}
      scaleTo={1}
      focusRadius={radius.button}
      clipFocusOverflow
    >
      {(focused: boolean) => {
        // The slider's look: soft fill at rest, white with black content on focus. `filled` (Watch
        // now) no longer stays white at rest - the focused button is the only white one.
        const tint = focused ? "#000" : active ? colors.accentRed : "#fff";
        return (
          <View style={[styles.detailBtn, iconOnly && styles.detailBtnIconOnly, focused && styles.detailBtnFocused]}>
            <Icon size={s(17)} color={tint} fill={iconFill || (active && !filled) ? tint : "none"} />
            {!iconOnly && <Text style={[styles.detailBtnText, focused && styles.detailBtnTextFocused]}>{label}</Text>}
          </View>
        );
      }}
    </Focusable>
  );
}

// Bigger than before per repeated request - still a 2:3 poster ratio.
const POSTER_W = s(260);
const POSTER_H = s(390);

const SCREEN_W = Dimensions.get("window").width;
const SCREEN_H = Dimensions.get("window").height;
// Approximate height of the divider + section label + cast row *plus* the content area's own
// bottom padding - together, this needs to equal the actual rendered height of everything
// below the hero, since HERO_HEIGHT is defined as "whatever's left after that". Undercounting
// it (as a previous pass did, only accounting for the cast row and not the padding stacked on
// top of it) left the total content a little taller than the screen, which was still forcing a
// small, technically-unnecessary scroll for a plain movie with nothing else below the cast.
const CAST_BLOCK_ESTIMATE = s(210);
// Floor raised to comfortably fit the bigger poster above - it (and the info column beside it)
// sit flush with the hero's own bottom edge now (see `poster`/`infoCol` below), so the hero
// itself needs to be at least tall enough for that poster regardless of how short the actual
// screen turns out to be.
// Light shade on the text's side (strongest at the edge, gone past the middle) and a bottom fade
// into the page's black - the slider's look (HomeHero).
const SIDE_SHADE = blackFade(0.82, 0, 0, 0.62);
const BOTTOM_SHADE = blackFade(0, 1, 0.5, 1);
const HERO_HEIGHT = Math.max(POSTER_H + s(40), SCREEN_H - CAST_BLOCK_ESTIMATE);
// A series' hero is shorter, so its season chips and episode cards show in full on the first screen
// without scrolling (with the film-sized hero - its height floored by the big poster - only the top
// of the episode cards showed). SERIES_BELOW_HERO was sized for the season chip row plus a row of
// cards; the chips have since moved into the hero's buttons (SeasonStepper), and that freed space
// is kept on purpose - the cards sit higher and the episode title shows on the first screen too. Floored so the title/logo, facts
// and buttons column still fits; the poster shrinks to match.
const SERIES_BELOW_HERO = s(246);
const HERO_HEIGHT_SERIES = Math.min(HERO_HEIGHT, Math.max(s(300), SCREEN_H - SERIES_BELOW_HERO));
const POSTER_H_SERIES = Math.min(POSTER_H, HERO_HEIGHT_SERIES - s(40));
const POSTER_W_SERIES = Math.round((POSTER_H_SERIES * 2) / 3);
// Ends at the screen's actual horizontal midpoint, not a fixed width - the section starts at
// spacing.contentStart from the left (the body's own paddingLeft), so capping its width at
// half the screen minus that offset is what makes it stop exactly at mid-screen on any
// device instead of a fixed 480px that only happened to look that way on one resolution.
const CAST_MAX_WIDTH = SCREEN_W / 2 - spacing.contentStart;

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: colors.bg },
  // A real (not flush-to-the-edge) gap below the cast row for a plain movie - factored into
  // CAST_BLOCK_ESTIMATE above so the hero still shrinks to leave exactly this much room, not
  // more (which would force a needless scroll) or less (which would crowd the bottom edge).
  content: { paddingBottom: s(40) },
  // The cast is the last thing on a series page now (it used to be the episode row, which needed a
  // big s(150) cushion to not sit flush against the bottom edge) - only a small margin below it.
  seriesContent: { paddingBottom: s(28) },
  hero: { height: HERO_HEIGHT, position: "relative", overflow: "hidden" },
  heroSeries: { height: HERO_HEIGHT_SERIES },
  posterSeries: { width: POSTER_W_SERIES, height: POSTER_H_SERIES },
  infoColSeries: { right: POSTER_W_SERIES + s(28) + s(48) },
  heroBackdrop: { position: "absolute", top: 0, left: 0, right: 0, width: "100%", aspectRatio: 16 / 9 },
  // Poster on the end side, text starting right after the sidebar - matches the app's own
  // left-to-right content flow (sidebar, then content) instead of mirroring the RTL web
  // layout, which put them on the opposite sides. Back is handled by the remote's own back
  // button (see the BackHandler above) - no on-screen back button needed.
  // bottom: 0 pushed the Watch/Favorite buttons (the last thing in infoCol) flush against the
  // divider that starts the cast section right below it, with no breathing room between them
  // at all - a small inset again, just much smaller than the original one, keeps the poster
  // and buttons close to that same level without touching it.
  poster: {
    position: "absolute",
    bottom: s(14),
    right: s(48),
    width: POSTER_W,
    height: POSTER_H,
    borderRadius: s(12),
    backgroundColor: colors.cardBg,
    ...cardShadow(),
  },
  infoCol: {
    position: "absolute",
    bottom: s(14),
    left: spacing.contentStart,
    right: POSTER_W + s(28) + s(48),
    gap: s(8),
  },
  titleLogo: { marginBottom: s(2) },
  // Stands in for a missing title logo - enlarged (was fs(28), then 38, then 44) to hold its own against the s(95)
  // logo it replaces, per request.
  // Only shown for titles with no logo - bigger and in capitals so it reads like one (per request).
  title: { color: "#fff", fontSize: fs(58), lineHeight: fs(66), fontFamily: font.black, textTransform: "uppercase", maxWidth: s(680) },
  metaRow: { flexDirection: "row", gap: s(12), flexWrap: "wrap", alignItems: "center" },
  ageBadge: { borderWidth: 1.5, borderColor: "rgba(255,255,255,0.5)", borderRadius: 4, paddingHorizontal: s(6), paddingVertical: s(1) },
  ageBadgeText: { color: "#fff", fontSize: fs(11), fontFamily: font.black },
  // Same box as ageBadge, with a solid white frame - the work's best available resolution, right after the age rating.
  qualityBadge: { borderWidth: 1.5, borderColor: "#fff", borderRadius: 4, paddingHorizontal: s(6), paddingVertical: s(1) },
  familyBadge: { alignItems: "center", justifyContent: "center", paddingHorizontal: s(2) },
  qualityBadgeText: { color: "#fff", fontSize: fs(11), fontFamily: font.black },
  // Matches ageBadge's own bordered-pill look (right above) rather than the poster-corner
  // partBadge's flush-tag treatment - this one sits inline among other plain-bordered meta
  // badges in running text, not overlaid on an image corner, so it reads as one deliberate family
  // of badges instead of a mismatched solid-circle sticker dropped into a text row.
  partBadgeHero: {
    borderWidth: 1.5,
    borderColor: "rgba(255,255,255,0.5)",
    borderRadius: s(6),
    paddingHorizontal: s(8),
    paddingVertical: s(2),
  },
  partBadgeHeroText: { color: "#fff", fontSize: fs(12), fontFamily: font.black },
  meta: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.bold },
  story: { color: colors.textSecondary, fontSize: fs(14), lineHeight: fs(21), maxWidth: s(760), fontFamily: font.semiBold },
  factsRow: { flexDirection: "row", gap: s(12), flexWrap: "wrap", alignItems: "center" },
  factMeta: { color: colors.textMuted, fontSize: fs(12), fontFamily: font.bold },
  imdbBadge: { backgroundColor: colors.imdbYellow, borderRadius: 3, paddingHorizontal: s(5), paddingVertical: s(1) },
  imdbBadgeText: { color: "#000", fontSize: fs(9), fontFamily: font.black },
  factRating: { color: "#fff", fontSize: fs(13), fontFamily: font.black },
  buttonsRow: { flexDirection: "row", alignItems: "center", gap: s(12), marginTop: s(12) },
  detailBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: s(9),
    height: s(48),
    paddingHorizontal: s(26),
    borderRadius: radius.button,
    backgroundColor: button.rest,
  },
  detailBtnIconOnly: { width: s(48), paddingHorizontal: 0 },
  detailBtnFocused: { backgroundColor: button.focused },
  detailBtnText: { color: button.text, fontSize: fs(14), fontFamily: font.bold, includeFontPadding: false },
  detailBtnTextFocused: { color: button.textFocused },
  body: { paddingHorizontal: s(32), paddingLeft: spacing.contentStart },
  divider: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.15)", marginBottom: s(14), maxWidth: CAST_MAX_WIDTH },
  // On a series the cast comes after the episode title/description - a clear gap above its divider,
  // which otherwise sat tucked right under the description text.
  // Deliberately empty black space before the cast, so the page doesn't feel crowded.
  dividerAfterEpisodes: { marginTop: s(64) },
  sectionLabelRow: { flexDirection: "row", alignItems: "center", gap: s(8), marginBottom: s(12) },
  sectionLabel: { color: colors.textSecondary, fontSize: fs(13), fontFamily: font.bold },
  // Capped at the screen's actual midpoint (not the earlier full-bleed-to-the-edge horizontal
  // scroller) and pulled up closer to the divider - a smaller, tighter block instead of a
  // section that dominated the whole lower half of the screen.
  castSection: { marginBottom: s(8), maxWidth: CAST_MAX_WIDTH },
  // Other Parts specifically - same block, just without the half-screen cap above, per explicit
  // request: a franchise's other entries read as clipped/cut off at the screen's midpoint
  // otherwise, unlike Cast & Crew where that cap is intentional (a tighter block reads better
  // for a row of small round avatars than one stretched across the full width).
  partsSection: { marginBottom: s(8) },
  fullWidthDivider: { height: StyleSheet.hairlineWidth, backgroundColor: "rgba(255,255,255,0.15)", marginBottom: s(14) },
  // paddingLeft here (not just paddingRight) - without it the first cast/season/episode item
  // in these horizontal scrollers sits flush against x=0 with no buffer of its own, so its
  // focus-scale grows into nothing and clips exactly on that leading edge. paddingVertical is
  // the other half of the same problem on this row specifically: a horizontal ScrollView's own
  // box is only ever as tall as its *unscaled* content, so with no vertical buffer at all a
  // focused avatar's scale-up had nowhere to grow but into the ScrollView's own clipped edge -
  // that's what was still cropping the top of the photo specifically while it had focus.
  // paddingLeft/Right widened (was 16/24, then 28/32 - still reported as clipped at both ends) -
  // per explicit request: a focused card's own border/scale-up right at either edge of these
  // horizontal rows had nowhere to grow into, reading as the selection highlight getting clipped
  // right at the screen's edge.
  castRow: { gap: s(20), paddingLeft: s(36), paddingRight: s(40), paddingVertical: s(14) },
  castItem: { alignItems: "center", width: s(64) },
  castAvatar: {
    // A plain circle center-crops a portrait TMDB headshot, which on many photos chops the
    // top of the head off since the face sits above center in the source frame. A portrait-
    // ratio rounded rect keeps the vertical extent a circle would have discarded.
    width: s(60),
    height: s(80),
    borderRadius: s(12),
    overflow: "hidden",
    borderWidth: 2,
    borderColor: "transparent",
    backgroundColor: colors.cardBg,
  },
  castAvatarImg: { width: "100%", height: "100%" },
  castAvatarPlaceholder: { width: "100%", height: "100%", alignItems: "center", justifyContent: "center", backgroundColor: "#27272a" },
  castAvatarInitial: { color: "#fff", fontSize: fs(18), fontFamily: font.black },
  castName: { color: "#fff", fontSize: fs(10.5), fontFamily: font.bold, marginTop: s(6), textAlign: "center" },
  // Same footprint as a real cast card (castAvatar/castName above) so the section doesn't
  // visibly resize once the real data replaces this.
  // castRow itself has no flexDirection - the real cast list gets its row layout for free from
  // ScrollView's own `horizontal` prop, which this plain View placeholder doesn't have.
  castSkeletonRow: { flexDirection: "row" },
  castSkeletonItem: { width: s(60), alignItems: "center" },
  castSkeletonAvatar: { width: s(60), height: s(80), borderRadius: s(12), backgroundColor: "#27272a" },
  castSkeletonLine: { width: s(40), height: s(9), borderRadius: s(4), backgroundColor: "#27272a", marginTop: s(8) },
  castRole: { color: colors.textFaint, fontSize: fs(9), fontFamily: font.semiBold, textAlign: "center", textTransform: "uppercase" },
  // No season chips above the cards any more (the season picker moved into the hero's button row),
  // so the cards sit right under the hero, in the space the chips used to take.
  seasons: { marginTop: s(4) },
  episodeList: { gap: s(16), marginTop: s(8), paddingVertical: s(14), paddingLeft: s(36), paddingRight: s(40) },
  emptySeasonBox: { marginTop: s(8), paddingVertical: s(28), paddingHorizontal: s(16), alignItems: "center" },
  emptySeasonText: { color: colors.textMuted, fontSize: fs(13), fontFamily: font.semiBold },
  // The frame hugs the image now (was an s(8)-padded grey box around it, reported as the frame
  // looking the wrong size). overflow:hidden is safe again since the card no longer scales.
  episodeCard: {
    width: s(280), // v257: a little bigger (was 240)
    borderRadius: s(10),
    backgroundColor: "#000",
    borderWidth: s(3),
    borderColor: "transparent",
    overflow: "hidden",
  },
  // No overflow:hidden on this box anymore - it sits inside a card the focus scale transform
  // (Focusable's scaleTo) resizes as one unit, and clipping a *child* box that way (overflow:
  // hidden on a box whose own parent is being transform-scaled) rendered as the card visibly
  // narrowing and cropping its own content on some devices/GPUs while the transform was live -
  // reported as "the episode with focus on it gets cropped, on some devices." The image itself
  // now rounds its own corners directly (episodeThumb's own borderRadius) instead, which doesn't
  // need any ancestor clip to look right.
  episodeSkeletonRow: { flexDirection: "row" },
  episodeSkeletonCard: { width: s(280), aspectRatio: 16 / 9, borderRadius: s(10), backgroundColor: "#27272a" },
  episodeThumbBox: { width: "100%", aspectRatio: 16 / 9, backgroundColor: "#000" },
  episodeNumberBadge: {
    position: "absolute",
    top: s(6),
    left: s(6),
    backgroundColor: "rgba(0,0,0,0.75)",
    minWidth: s(28),
    height: s(28),
    borderRadius: s(14),
    paddingHorizontal: s(4),
    alignItems: "center",
    justifyContent: "center",
  },
  episodeNumberText: { color: "#fff", fontSize: fs(14), fontFamily: font.black },
  // Filled white circle (not just an outline) so a black check reads clearly regardless of
  // whatever's behind it in the thumbnail - same treatment as the color-swatch checkmarks in
  // SettingsScreen.
  episodeWatchedBadge: {
    position: "absolute",
    top: s(6),
    right: s(6),
    width: s(22),
    height: s(22),
    borderRadius: s(11),
    backgroundColor: "#fff",
    alignItems: "center",
    justifyContent: "center",
  },
  episodeDurationBadge: {
    position: "absolute",
    bottom: s(6),
    right: s(6),
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 4,
    paddingHorizontal: s(6),
    paddingVertical: s(2),
  },
  episodeDurationText: { color: "#fff", fontSize: fs(12.5), fontFamily: font.bold },
  episodeComingSoonBadge: {
    position: "absolute",
    bottom: s(6),
    left: s(6),
    backgroundColor: "rgba(0,0,0,0.75)",
    borderRadius: 4,
    paddingHorizontal: s(6),
    paddingVertical: s(2),
  },
  episodeComingSoonText: { color: colors.textSecondary, fontSize: fs(10), fontFamily: font.bold },
  episodePlayOverlay: { ...StyleSheet.absoluteFill, alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.35)" },
  // One shared block below the whole row instead of per-card text - see focusedEpisodeId's own
  // comment. Bigger type than the old per-card title/story now that it's not competing for space
  // inside a small card.
  episodeInfoBlock: {
    marginTop: s(22),
    maxWidth: CAST_MAX_WIDTH,
    gap: s(6),
    height: fs(17) + fs(26) + 3 * fs(21) + 2 * s(6),
    overflow: "hidden",
  },
  episodeInfoYear: { color: colors.textMuted, fontSize: fs(12), lineHeight: fs(17), fontFamily: font.bold },
  // Both bumped slightly (was 16/13) per explicit request - easier to read at a glance from the
  // couch without the title/description reading as an afterthought next to the episode cards.
  episodeInfoTitle: { color: "#fff", fontSize: fs(18), lineHeight: fs(26), fontFamily: font.bold },
  episodeInfoStory: { color: colors.textMuted, fontSize: fs(14), lineHeight: fs(21), fontFamily: font.semiBold },
});

function cardShadow() {
  return {
    shadowColor: "#000",
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.5,
    shadowRadius: 20,
  };
}
