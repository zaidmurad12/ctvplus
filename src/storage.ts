import AsyncStorage from "@react-native-async-storage/async-storage";

const KEYS = {
  lang: "cinemana.lang",
  // Language of titles/stories/episode names, apart from the menus - "auto" follows `lang` (see contentLang.ts).
  contentLang: "cinemana.contentLang",
  subtitleSettings: "cinemana.subtitleSettings",
  watchLater: "cinemana.watchLater",
  watchHistory: "cinemana.watchHistory",
  watchedEpisodes: "cinemana.watchedEpisodes",
  uiScale: "cinemana.uiScale",
  // A global preference, not per-title - picking a quality in the player's own quality panel
  // (see VideoPlayer.tsx's QualityPanel) is meant to "stick" for every title played after that,
  // the same way subtitleSettings already does, not just the one currently open.
  preferredQuality: "cinemana.preferredQuality",
  // Keyed by movie/episode id -> subtitleDelayMs (see VideoPlayer.tsx) - a sync fix (manual or
  // via the auto-sync button) is specific to that one title's particular file/rip, not a global
  // preference, so it's saved per-id instead of alongside SubtitleSettings.
  subtitleDelays: "cinemana.subtitleDelays",
  // Keyed by movie/episode id -> {positionSeconds, durationSeconds, updatedAt} (see
  // VideoPlayer.tsx) - lets a title resume from where playback last stopped instead of always
  // restarting from zero.
  watchProgress: "cinemana.watchProgress",
  // Movies/Series browse filters (genre, language, sort) - one entry per type, suffixed ".movie"/".series".
  browseFilters: "cinemana.browseFilters",
  onlyAvailable: "cinemana.onlyAvailable",
  // Title id -> the Cinemana entry number once found for it (see api.ts findCinemanaMatch).
  savedMatches: "cinemana.savedMatches",
  // When this TV last sent the sources' newly added titles to the server (see sourceSync.ts).
  latestSyncAt: "cinemana.latestSyncAt",
  // Source entry numbers the server has already handled, so each sync sends only what is new.
  latestSyncedNb: "cinemana.latestSyncedNb",
  // The server's answers behind Home, and the first page of the Movies/Series lists, as last
  // received - drawn at once on the next launch while the free server wakes up (see api.ts).
  homeCache: "cinemana.homeCache",
  browseCache: "cinemana.browseCache",
  // Series id -> "season:episode" of the episode last played, so its details page opens on it.
  lastEpisodes: "cinemana.lastEpisodes",
  // Settings > family viewing: skip the scenes the source marks (see api.ts mapCinemanaSkips). On by default.
  familyFilter: "cinemana.familyFilter",
  // Search queries that led to opening a title, newest first (see SearchScreen).
  recentSearches: "cinemana.recentSearches",
  // Settings > Account: the app's own account session (token + username, never the PIN) - see
  // viewerAccount.ts and accountSync.ts.
  viewerAccount: "ctv.viewerAccount",
} as const;

async function loadJson<T>(key: string, fallback: T): Promise<T> {
  try {
    const raw = await AsyncStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch (err) {
    console.error(`[storage] Failed to load "${key}":`, err);
    return fallback;
  }
}

// loadJson collapses "never saved" and "saved as the fallback value" into the same return value
// - not enough to tell whether this is a genuinely first launch (see App.tsx's uiScale loading,
// which needs exactly that to know whether it's safe to seed a device-specific default instead
// of DEFAULT_UI_SCALE).
async function hasStoredValue(key: string): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(key)) != null;
  } catch {
    return false;
  }
}

function saveJson(key: string, value: unknown) {
  AsyncStorage.setItem(key, JSON.stringify(value)).catch((err) =>
    console.error(`[storage] Failed to save "${key}":`, err)
  );
}

export const storageKeys = KEYS;
export { loadJson, saveJson, hasStoredValue };
