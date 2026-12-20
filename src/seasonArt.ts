import { useEffect, useMemo, useState } from "react";
import type { Movie } from "./api";
import { fetchSeasonPosters } from "./api";
import { loadJson, saveJson, storageKeys } from "./storage";

// v293: the Library shows a series at the season it was left on - that season's own poster instead of
// the series' first one. Series id -> season number -> poster path, kept on the TV: filled whenever a
// series' details page loads (it has every season already), and asked from the server (one light
// /shows/:id, no episodes) only for a series the Library shows that isn't known yet.
type SeasonPosters = Record<string, Record<number, string>>;

let cache: SeasonPosters | null = null;
let loading: Promise<SeasonPosters> | null = null;
const inFlight = new Set<string>();
// Asked once per app run at most when the server can't answer (e.g. a source-only series).
const failed = new Set<string>();
const listeners = new Set<() => void>();

function load(): Promise<SeasonPosters> {
  if (cache) return Promise.resolve(cache);
  if (!loading) loading = loadJson<SeasonPosters>(storageKeys.seasonPosters, {}).then((map) => (cache = cache ?? map ?? {}));
  return loading;
}

let saveTimer: ReturnType<typeof setTimeout> | null = null;
function store(showId: string, posters: Record<number, string>): void {
  load().then((map) => {
    map[showId] = posters;
    listeners.forEach((fn) => fn());
    // Several series can arrive together - one write for all of them.
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(() => saveJson(storageKeys.seasonPosters, map), 1500);
  });
}

// Called by the details page once a series' seasons are in.
export function rememberSeasonArt(movie: Movie): void {
  if (movie.type !== "series" || !movie.seasons?.length) return;
  const posters: Record<number, string> = {};
  for (const season of movie.seasons) if (season.poster) posters[season.number] = season.poster;
  store(movie.id, posters);
}

// The poster of each listed series at its season (`seasons`: series id -> season number). A series
// with no poster for that season keeps its own (not in the returned map).
export function useSeasonPosters(seasons: Record<string, number>): Record<string, string> {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    listeners.add(bump);
    let alive = true;
    load().then((map) => {
      if (!alive) return;
      bump();
      for (const id of Object.keys(seasons)) {
        if (map[id] || inFlight.has(id) || failed.has(id)) continue;
        inFlight.add(id);
        fetchSeasonPosters(id)
          .then((posters) => store(id, posters))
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
    const out: Record<string, string> = {};
    if (cache) {
      for (const [id, number] of Object.entries(seasons)) {
        const poster = cache[id]?.[number];
        if (poster) out[id] = poster;
      }
    }
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seasons, tick]);
}
