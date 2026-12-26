import React, { useEffect, useRef, useState } from "react";
import { View, Text, ScrollView, Pressable, StyleSheet, Animated, useWindowDimensions } from "react-native";
import type { Episode, Season } from "../api";
import EpisodeCardFace from "./EpisodeCardFace";
import SeasonPicker from "./SeasonPicker";
import FocusRing from "./FocusRing";
import { colors, font } from "../theme";
import { numberedEpisodeName, watchedCountText } from "../nextEpisode";
import { loadWatchProgressMap, type WatchProgressEntry } from "../watchProgress";
import { s, fs } from "../scale";
import { Lang, formatDate, pickText } from "../i18n";
import { useContentLang } from "../contentLang";

// The cards, the season button above them, or that button while it is active (up/down flip the season).
export type EpisodeRowZone = "cards" | "seasonButton" | "seasonPicking";

interface Props {
  season: Season;
  // Every season of the show: the season button above the cards.
  seasons: Season[];
  // The season the button shows while active (index into `seasons`) - the cards follow a moment later.
  seasonPickIndex: number;
  backdrop?: string;
  poster?: string;
  // Which card is highlighted - driven entirely by the parent's own JS state (VideoPlayer's
  // dpadNavActive-routed left/right, same philosophy as the player's other three controls), not
  // real Android focus. There is nothing else in this row for Android's own focus engine to find
  // at all - see the screen-level comment on why that's deliberate.
  activeIndex: number;
  // Where the D-pad is inside the row (see VideoPlayer's onNavKey).
  focusZone: EpisodeRowZone;
  // Fades with the rest of the player's bars (see barsHidden) while open, and unmounts outright
  // on close (select/back) - see VideoPlayerScreen's own closeEpisodeRow.
  hidden: boolean;
  currentEpisodeId?: string;
  resolvingEpisodeId: string | null;
  isEpisodeWatched: (seasonNumber: number, episodeNumber: number) => boolean;
  lang: Lang;
  onSelectEpisode: (episode: Episode) => void;
  // Reports this row's own rendered height once measured, so VideoPlayerScreen can size the
  // shared dark scrim to match instead of guessing a fixed value.
  onHeightChange?: (height: number) => void;
}

const CARD_WIDTH = 286;
const CARD_GAP = 14;
// Widened (was 24) - a focused card's own border had nowhere to grow into right at either edge
// of this row, reading as the highlight getting clipped there (the same fix already applied to
// MovieDetailsScreen's own season/episode/cast rows, which don't share this component).
const LIST_PADDING = 36;
// How far the incoming season's content starts offset (then animates to 0) when switching
// seasons - large enough to read as a deliberate slide, not just a fade.
const SEASON_SLIDE_DISTANCE = 36;
// Only the cards around the highlighted one are built - a long season has hundreds, and building
// them all is what made opening the row and switching seasons slow.
const WINDOW_BEFORE = 6;
const WINDOW_AFTER = 8;

const EpisodeCard = React.memo(function EpisodeCard({
  ep,
  left,
  backdrop,
  poster,
  isActive,
  isPlayingNow,
  watched,
  fraction,
  resolving,
  lang,
  onSelect,
}: {
  // How far it got, when stopped part-way (a white bar along the picture's foot).
  fraction?: number;
  ep: Episode;
  left: number;
  backdrop?: string;
  poster?: string;
  isActive: boolean;
  isPlayingNow: boolean;
  watched: boolean;
  resolving: boolean;
  lang: Lang;
  onSelect: (episode: Episode) => void;
}) {
  return (
    <Pressable style={[styles.cardSlot, { left }]} onPress={() => onSelect(ep)}>
      <View style={styles.frame}>
        <FocusRing visible={isActive} radius={s(10)} />
        <View style={styles.thumbBox}>
          <EpisodeCardFace
            ep={ep}
            lang={lang}
            backdrop={backdrop}
            poster={poster}
            focused={isActive}
            watched={watched}
            fraction={fraction}
            resolving={resolving}
            playingNow={isPlayingNow}
          />
        </View>
      </View>
    </Pressable>
  );
});

// One season at a time, replaced wholesale when the viewer picks another with the season button
// above the cards. The darkening behind this is drawn centrally by VideoPlayerScreen (see its own
// bottomScrim comment). Wrapped in React.memo below: nothing about the list changes on the
// player's own periodic re-renders.
function EpisodeRow({
  season,
  seasons,
  seasonPickIndex,
  backdrop,
  poster,
  activeIndex,
  focusZone,
  hidden,
  currentEpisodeId,
  resolvingEpisodeId,
  isEpisodeWatched,
  lang,
  onSelectEpisode,
  onHeightChange,
}: Props) {
  const clang = useContentLang();
  // Read once as the row opens: where each episode was stopped.
  const [progress, setProgress] = useState<Record<string, WatchProgressEntry>>({});
  useEffect(() => {
    let alive = true;
    loadWatchProgressMap().then((map) => alive && setProgress({ ...map }));
    return () => {
      alive = false;
    };
  }, []);
  const scrollRef = useRef<any>(null);
  const scrollXRef = useRef(0);
  const previousSeasonIdRef = useRef(season.id);
  const { width: viewportWidth } = useWindowDimensions();

  useEffect(() => {
    if (previousSeasonIdRef.current !== season.id) {
      previousSeasonIdRef.current = season.id;
      scrollXRef.current = 0;
      scrollRef.current?.scrollTo({ x: 0, animated: false });
      return;
    }

    const cardLeft = s(LIST_PADDING) + activeIndex * (s(CARD_WIDTH) + s(CARD_GAP));
    const cardRight = cardLeft + s(CARD_WIDTH);
    const visibleLeft = scrollXRef.current + s(LIST_PADDING);
    const visibleRight = scrollXRef.current + viewportWidth - s(LIST_PADDING);
    let nextX = scrollXRef.current;
    if (cardLeft < visibleLeft) nextX = Math.max(0, cardLeft - s(LIST_PADDING));
    else if (cardRight > visibleRight) nextX = cardRight - viewportWidth + s(LIST_PADDING);

    // Keep focus movement inside the visible cards free of scroll animation. Only scroll at the
    // row edges, so held D-pad input doesn't queue a separate full-card animation per press.
    if (nextX !== scrollXRef.current) {
      scrollXRef.current = nextX;
      scrollRef.current?.scrollTo({ x: nextX, animated: true });
    }
  }, [activeIndex, season.id, viewportWidth]);

  // Slides the whole card row in from below (moving to a later/"down" season) or from above
  // (moving to an earlier/"up" one) instead of just hard-cutting to the new season's cards -
  // requested as a smooth, directional transition between seasons.
  const slideAnim = useRef(new Animated.Value(0)).current;
  const fadeAnim = useRef(new Animated.Value(1)).current;
  const prevSeasonNumberRef = useRef(season.number);
  useEffect(() => {
    const prev = prevSeasonNumberRef.current;
    prevSeasonNumberRef.current = season.number;
    if (prev === season.number) return;
    const direction = season.number > prev ? 1 : -1;
    slideAnim.setValue(direction * s(SEASON_SLIDE_DISTANCE));
    fadeAnim.setValue(0.3);
    Animated.parallel([
      Animated.timing(slideAnim, { toValue: 0, duration: 280, useNativeDriver: true }),
      Animated.timing(fadeAnim, { toValue: 1, duration: 220, useNativeDriver: true }),
    ]).start();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [season.number]);

  const count = season.episodes.length;
  const shownEpisode = season.episodes[Math.min(Math.max(activeIndex, 0), Math.max(count - 1, 0))];
  const shownDate = shownEpisode?.airDate ? formatDate(shownEpisode.airDate, lang) : null;
  const shownStory = shownEpisode ? pickText(shownEpisode.storyAr, shownEpisode.storyEn, clang) : "";
  const watchedCount = season.episodes.filter((ep) => isEpisodeWatched(season.number, ep.number) && !progress[ep.id]).length;
  const step = s(CARD_WIDTH) + s(CARD_GAP);
  const windowStart = Math.max(0, activeIndex - WINDOW_BEFORE);
  const windowEnd = Math.min(count, activeIndex + WINDOW_AFTER + 1);

  return (
    <View
      style={[styles.wrap, hidden && styles.hiddenWrap]}
      pointerEvents={hidden ? "none" : "box-none"}
      onLayout={(e) => onHeightChange?.(e.nativeEvent.layout.height)}
    >
      {seasons.length > 1 && (
        <View style={styles.seasonRow} pointerEvents="none">
          <SeasonPicker
            season={season}
            seasons={seasons}
            pickIndex={seasonPickIndex}
            lang={lang}
            focused={focusZone !== "cards"}
            open={focusZone === "seasonPicking"}
          />
        </View>
      )}
      <Animated.View style={{ transform: [{ translateY: slideAnim }], opacity: fadeAnim }}>
        <ScrollView
          ref={scrollRef}
          horizontal
          showsHorizontalScrollIndicator={false}
          scrollEnabled={false}
          contentContainerStyle={styles.list}
        >
          <View style={[styles.track, { width: Math.max(0, count * step - s(CARD_GAP)) }]}>
            {season.episodes.slice(windowStart, windowEnd).map((ep, offset) => {
              const i = windowStart + offset;
              return (
                <EpisodeCard
                  key={ep.id}
                  ep={ep}
                  left={i * step}
                  backdrop={backdrop}
                  poster={poster}
                  isActive={i === activeIndex && focusZone === "cards"}
                  isPlayingNow={ep.id === currentEpisodeId}
                  watched={isEpisodeWatched(season.number, ep.number) && !progress[ep.id]}
                  fraction={progress[ep.id]?.durationSeconds > 0 ? progress[ep.id].positionSeconds / progress[ep.id].durationSeconds : undefined}
                  resolving={resolvingEpisodeId === ep.id}
                  lang={lang}
                  onSelect={onSelectEpisode}
                />
              );
            })}
          </View>
        </ScrollView>
      </Animated.View>

      {/* The highlighted episode's name, release date and story. A fixed height, so moving between episodes with short and
          long ones never shifts the cards. */}
      <View style={styles.infoBlock} pointerEvents="none">
        {!!shownEpisode && (
          <View style={styles.infoHead}>
            <Text numberOfLines={1} style={styles.infoTitle}>{numberedEpisodeName(shownEpisode, clang, lang)}</Text>
            {!!shownDate && <View style={styles.infoDot} />}
            {!!shownDate && <Text style={styles.infoDate}>{shownDate}</Text>}
            {watchedCount > 0 && <View style={styles.infoDot} />}
            {watchedCount > 0 && <Text style={styles.infoDate}>{watchedCountText(watchedCount, count, lang)}</Text>}
          </View>
        )}
        {!!shownStory && (
          <Text numberOfLines={2} style={styles.infoStory}>
            {shownStory}
          </Text>
        )}
      </View>
    </View>
  );
}

export default React.memo(EpisodeRow);

const thumbHeight = Math.round((s(CARD_WIDTH) * 9) / 16);

const styles = StyleSheet.create({
  wrap: { position: "absolute", left: 0, right: 0, bottom: s(22), paddingBottom: s(18), paddingTop: s(28) },
  hiddenWrap: { opacity: 0 },
  seasonRow: { marginHorizontal: s(LIST_PADDING), marginBottom: s(4) },
  infoBlock: { marginTop: s(2), marginHorizontal: s(LIST_PADDING), maxWidth: "72%", height: fs(30) + 2 * fs(23), overflow: "hidden" },
  infoHead: { flexDirection: "row", alignItems: "center", gap: s(10), height: fs(30) },
  infoTitle: { flexShrink: 1, color: "#fff", fontSize: fs(18), lineHeight: fs(30), fontFamily: font.bold },
  infoDot: { width: s(4), height: s(4), borderRadius: s(2), backgroundColor: colors.textMuted },
  infoDate: { color: colors.textMuted, fontSize: fs(14), lineHeight: fs(30), fontFamily: font.semiBold },
  infoStory: { color: colors.textSecondary, fontSize: fs(14.5), lineHeight: fs(23), fontFamily: font.semiBold },
  // Vertical room so the highlight ring outside the card isn't clipped by the scroll view.
  list: { paddingHorizontal: s(LIST_PADDING), paddingVertical: s(12) },
  track: { height: thumbHeight },
  cardSlot: { position: "absolute", top: 0, width: s(CARD_WIDTH) },
  frame: { width: s(CARD_WIDTH), height: thumbHeight, borderRadius: s(10), backgroundColor: "#000" },
  thumbBox: { flex: 1, borderRadius: s(10), overflow: "hidden", backgroundColor: "#000" },
});
