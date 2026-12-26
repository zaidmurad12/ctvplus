import { useEffect, useMemo, useState } from "react";
import type { Movie } from "./api";
import { fetchSeasonArt } from "./api";
import { loadJson, saveJson, storageKeys } from "./storage";

// The Library shows a series at the season it was left on: that season's own poster (My List) and its
// wide picture (continue watching, v294) instead of the series' own. Series id -> season number ->
// pictures, kept on the TV: filled whenever a series' details page loads (it has every season
// already), and asked from the server (one light /shows/:id, no episodes) only for a series the
// Library shows that isn't known yet.
export interface SeasonPictures {
  poster?: string;
  backdrop?: string;
  year?: number;
  episodes?: number;
}
type SeasonArtMap = Record<string, Record<number, SeasonPictures>>;

let cache: SeasonArtMap | null = null;
let loading: Promise<SeasonArtMap> | null = null;
const inFlight = new Set<string>();
// Asked once per app run at most when the server can't answer (e.g. a source-only series).
const failed = new Set<string>();
const listeners = new Set<() => void>();

function load(): Promise<SeasonArtMap> {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = loadJson<SeasonArtMap>(storageKeys.seasonArt, {}).then((map) => (cache = cache ?? map ?? {}));
  return loading;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function store(showId: string, pictures: Record<number, SeasonPictures>): void {
  load().then((map) => {
    map[showId] = pictures;
    listeners.forEach((fn) => fn());
    // Several series can arrive together - one write for all of them.
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveJson(storageKeys.seasonArt, map), 1500);
  });
}

// Called by the details page once a series' seasons are in.
export function rememberSeasonArt(movie: Movie): void {
  if (movie.type !== "series" || !movie.seasons?.length) return;
  const pictures: Record<number, SeasonPictures> = {};
  for (const season of movie.seasons) {
    pictures[season.number] = {
      poster: season.poster,
      backdrop: season.backdrop,
      year: season.airDate ? new Date(season.airDate).getFullYear() || undefined : undefined,
      episodes: season.episodes.length,
    };
  }
  store(movie.id, pictures);
}

// The pictures of each listed series at its season (`seasons`: series id -> season number). A series
// with none for that season keeps its own (not in the returned map).
export function useSeasonArt(seasons: Record<string, number>): Record<string, SeasonPictures> {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    let alive = true;
    load().then((map) => {
      if (!alive) return;
      bump();
      for (const id of Object.keys(seasons)) {
        // (Kept before v305 without the seasons' facts: asked for once more.)
        const known = map[id] && Object.values(map[id]).every((p) => p.episodes != null);
        if (known || inFlight.has(id) || failed.has(id)) continue;
        inFlight.add(id);
        fetchSeasonArt(id)
          .then((pictures) => store(id, pictures))
          .catch(() => failed.add(id))
          .finally(() => inFlight.delete(id));
      }
    });
    return () => {
      alive = false;
      listeners.delete(bump);
    };
  }, [seasons]);
  return useMemo(() => {
    const out: Record<string, SeasonPictures> = {};
    if (cache) {
      for (const [id, number] of Object.entries(seasons)) {
        const pictures = cache[id]?.[number];
        if (pictures) out[id] = pictures;
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasons, tick]);
}
