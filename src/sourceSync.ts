import { API_BASE } from "./api";
import { fetchCinemanaLatest } from "./providers/cinemana";
import { fetchCeeLatest } from "./providers/cee";
import { loadJson, saveJson, storageKeys } from "./storage";

// Every few hours, from the viewer's own TV (inside Iraq - the only place the sources answer), the
// sources' "newly added" films and series (Cinemana's and CEE's) are sent to our server, which marks
// the ones we already have as playable and imports the missing ones (see the backend's
// admin/sourceLatest.ts). Runs well after startup and is entirely in the background - nothing on
// screen waits for it.
const SYNC_INTERVAL_MS = 3 * 60 * 60 * 1000;
// The server confirms which titles it has handled; those are remembered (newest first, bounded) and
// not sent again, so each sync carries only what the sources added since the last one. Cinemana's
// are remembered by their number alone, CEE's as "cee:<number>" (the server answers the same way).
const REMEMBER_MAX = 1200;

type Source = "cinemana" | "cee";

interface LatestItem {
  nb?: string | number;
  en_title?: string;
  ar_title?: string;
  year?: string | number;
  imdbUrlRef?: string;
}

const FETCH_LATEST: Record<Source, (kind: "movie" | "series") => Promise<LatestItem[]>> = {
  cinemana: (kind) => fetchCinemanaLatest(kind),
  cee: (kind) => fetchCeeLatest(kind),
};

const rememberKey = (source: Source, nb: string) => (source === "cee" ? `cee:${nb}` : nb);
// Some entries are only a trailer, named "... - قريباً / Coming Soon" (the server marks the title
// with a "قريباً" badge). Those are remembered as "<key>:soon", so once the source renames the
// entry to the real film it no longer matches and is sent again - and the badge comes off.
const SOON_END = /[-–—|:(]\s*(قريب(?:اً|ًا|ا)|coming\s*soon)[\s.!)]*$/i;
const isSoon = (item: LatestItem) => [item.en_title, item.ar_title].some((t) => !!t && SOON_END.test(t.trim()));
const syncedKey = (key: string, soon: boolean) => (soon ? `${key}:soon` : key);

function toItem(item: LatestItem, kind: "movie" | "series", source: Source) {
  if (item.nb == null) return null;
  return {
    nb: String(item.nb),
    kind,
    source,
    enTitle: item.en_title?.trim() || undefined,
    arTitle: item.ar_title?.trim() || undefined,
    year: item.year != null ? String(item.year) : undefined,
    ref: item.imdbUrlRef?.trim() || undefined,
    soon: isSoon(item),
  };
}

// One source: its newest films and series, minus what was already sent. Returns whether the source
// answered at all, and the keys the server confirmed.
async function syncSource(source: Source, synced: Set<string>): Promise<{ reached: boolean; done: string[] }> {
  const [movies, series] = await Promise.all([
    FETCH_LATEST[source]("movie").catch(() => [] as LatestItem[]),
    FETCH_LATEST[source]("series").catch(() => [] as LatestItem[]),
  ]);
  const reached = movies.length > 0 || series.length > 0;
  const items = [...movies.map((m) => toItem(m, "movie", source)), ...series.map((s) => toItem(s, "series", source))].filter(
    (x): x is NonNullable<typeof x> => !!x && !synced.has(syncedKey(rememberKey(source, x.nb), x.soon))
  );
  if (!items.length) return { reached, done: [] };
  const res = await fetch(`${API_BASE}/sources/latest`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ items: items.slice(0, 60).map(({ soon: _soon, ...rest }) => rest) }),
  });
  if (!res.ok) return { reached: false, done: [] };
  // The server wraps its answers as { success, data }.
  const body = (await res.json().catch(() => null)) as { done?: unknown; data?: { done?: unknown } } | null;
  const list = body?.data?.done ?? body?.done;
  const soonKeys = new Set(items.filter((x) => x.soon).map((x) => rememberKey(source, x.nb)));
  const done = Array.isArray(list) ? list.filter((x): x is string => typeof x === "string").map((k) => syncedKey(k, soonKeys.has(k))) : [];
  return { reached: true, done };
}

export async function syncLatestFromSources(): Promise<void> {
  const last = await loadJson<number>(storageKeys.latestSyncAt, 0);
  if (Date.now() - last < SYNC_INTERVAL_MS) return;
  const synced = new Set(await loadJson<string[]>(storageKeys.latestSyncedNb, []));
  // One source failing (blocked, down) doesn't hold back the other.
  const results = await Promise.all(
    (["cinemana", "cee"] as Source[]).map((source) => syncSource(source, synced).catch(() => ({ reached: false, done: [] as string[] })))
  );
  // Nothing reachable is retried on the next check; otherwise wait the full interval.
  if (results.some((r) => r.reached)) saveJson(storageKeys.latestSyncAt, Date.now());
  const done = results.flatMap((r) => r.done);
  // A trailer entry remembered under its plain number (before v271) is forgotten under that one, or
  // its rename to the real film would never be sent.
  const plainOfSoon = new Set(done.filter((k) => k.endsWith(":soon")).map((k) => k.slice(0, -":soon".length)));
  const kept = [...synced].filter((k) => !plainOfSoon.has(k));
  if (done.length) saveJson(storageKeys.latestSyncedNb, [...new Set([...done, ...kept])].slice(0, REMEMBER_MAX));
}
