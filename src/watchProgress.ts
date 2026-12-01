import { loadJson, saveJson, storageKeys } from "./storage";

// The resume-point map, read from storage once and then kept in memory: saving during playback
// used to re-read and re-parse the whole (ever-growing) map from storage every 10 seconds.
// Lives outside VideoPlayer (lazy-loaded) so deleting watch history (App.tsx) clears the same
// in-memory copy the player saves into - otherwise the next save would write the deleted entries back.
export interface WatchProgressEntry {
  positionSeconds: number;
  durationSeconds: number;
  updatedAt: number;
  // Only on the "series:<id>" entry (see VideoPlayer saveWatchProgress): which episode it is about.
  season?: number;
  episode?: number;
}
export const WATCH_PROGRESS_MAX = 300;

let watchProgressMap: Record<string, WatchProgressEntry> | null = null;
// accountSync.ts listens, to save the account's copy a little after the player saves.
const listeners = new Set<() => void>();
export function subscribeWatchProgress(fn: () => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
export function notifyWatchProgressChanged(): void {
  listeners.forEach((fn) => fn());
}

export function loadWatchProgressMap(): Promise<Record<string, WatchProgressEntry>> {
  if (watchProgressMap) return Promise.resolve(watchProgressMap);
  return loadJson<Record<string, WatchProgressEntry>>(storageKeys.watchProgress, {}).then((map) => (watchProgressMap = watchProgressMap ?? map ?? {}));
}

// One title out of the history: a film's resume point (its id) and a series' "continue watching"
// entry ("series:<id>"). A series' per-episode resume points stay - they're keyed by episode id and
// only matter if that episode is played again.
export function removeWatchProgress(keys: string[]): void {
  loadWatchProgressMap().then((map) => {
    let changed = false;
    keys.forEach((k) => {
      if (k in map) {
        delete map[k];
        changed = true;
      }
    });
    if (changed) {
      saveJson(storageKeys.watchProgress, map);
      notifyWatchProgressChanged();
    }
  });
}

export function clearWatchProgress(): void {
  loadWatchProgressMap().then((map) => {
    Object.keys(map).forEach((k) => delete map[k]);
    saveJson(storageKeys.watchProgress, map);
    notifyWatchProgressChanged();
  });
}

// Signing in on this TV: the account's saved resume points replace this TV's (in place - the
// player may hold the same object). Doesn't notify: nothing new to save back.
export function replaceWatchProgress(next: Record<string, WatchProgressEntry>): Promise<void> {
  return loadWatchProgressMap().then((map) => {
    Object.keys(map).forEach((k) => delete map[k]);
    Object.assign(map, next);
    saveJson(storageKeys.watchProgress, map);
  });
}
