import { cachedSearch } from "./searchCache";
import { getCinemanaLevel, getCinemanaToken, onCinemanaUnauthorized, subscribeCinemanaAccount } from "./cinemanaAuth";

const CINEMANA_BASE = "https://cinemana.shabakaty.com/api/android";

export interface CinemanaSearchItem {
  nb?: string | number;
  en_title?: string;
  ar_title?: string;
  imdbUrlRef?: string;
  year?: string | number;
  stars?: string | number;
  imgThumbObjUrl?: string;
  imgObjUrl?: string;
  type?: string;
  kind?: string | number;
  // The source's own tags - its "Arabic dubbed" / "مدبلج عربي" category marks the dubbed releases.
  categories?: Array<{ en_title?: string; ar_title?: string }>;
}

export interface CinemanaInfo extends CinemanaSearchItem {
  en_content?: string;
  ar_content?: string;
  trailer?: string;
  translations?: Array<{ name?: string; file?: string; url?: string }>;
  // Family-viewing cuts: "1" when the entry has them; the times are parallel start/end lists in seconds.
  parent_skipping?: string | number;
  skippingDurations?: { start?: Array<string | number>; end?: Array<string | number> } | null;
  introSkipping?: Array<{ start?: string | number; end?: string | number; control_level?: string }> | null;
}

export interface CinemanaVideo {
  resolution?: string;
  videoUrl?: string;
  url?: string;
  name?: string;
}

export interface CinemanaEpisode {
  season?: string | number;
  episodeNummer?: string | number;
  nb?: string | number;
  en_title?: string;
  ar_title?: string;
  en_content?: string;
  ar_content?: string;
  year?: string | number;
  imgObjUrl?: string;
  imgThumbObjUrl?: string;
  translations?: Array<{ name?: string; file?: string; url?: string }>;
}

// No request here used to have a timeout: a source that accepts the connection and then never answers
// (blocked/throttled network, overloaded server) left every caller waiting forever - the Watch button sat on
// "Preparing..." indefinitely. Bounded now so a dead source fails fast and the others still get their turn.
// See cee.ts's own identical constant for why this is 20s, not the original 8s - same reasoning,
// same fix, applies equally to this source's own matching searches.
const REQUEST_TIMEOUT_MS = 20000;
// See cee.ts's own identical retry logic for the full reasoning - a flaky (not dead) connection
// used to fail the whole request on one bad moment with no second attempt.
const REQUEST_RETRIES = 2;
const RETRY_DELAY_MS = 700;
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
// `anonymous` sends the request the way it always was, without the optional account (see
// cinemanaAuth.ts) - used where the answer must be what any viewer sees (sourceSync) and by the
// account check in Settings to compare the two.
interface RequestOptions {
  anonymous?: boolean;
}
async function fetchWithToken(url: string, token: string | null, signal: AbortSignal): Promise<Response> {
  return fetch(url, token ? { signal, headers: { Authorization: token } } : { signal });
}
async function requestOnce<T>(path: string, options: RequestOptions): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    const url = `${CINEMANA_BASE}${path}`;
    const token = options.anonymous ? null : await getCinemanaToken();
    let response = await fetchWithToken(url, token, controller.signal);
    if (token && response.status === 401) {
      // The token was refused: one refresh, else the request goes out anonymously as before.
      response = await fetchWithToken(url, await onCinemanaUnauthorized(token), controller.signal);
    }
    if (!response.ok) throw new Error(`Cinemana API error ${response.status}`);
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}
async function request<T>(path: string, options: RequestOptions = {}): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= REQUEST_RETRIES; attempt++) {
    try {
      return await requestOnce<T>(path, options);
    } catch (err) {
      lastError = err;
      if (attempt < REQUEST_RETRIES) await sleep(RETRY_DELAY_MS * (attempt + 1));
    }
  }
  throw lastError;
}

function asArray<T>(value: T[] | { data?: T[] } | null | undefined): T[] {
  return Array.isArray(value) ? value : value?.data ?? [];
}

export function makeCinemanaId(id: string | number): string {
  return `cinemana:${String(id)}`;
}

export function isCinemanaId(id: string): boolean {
  return id.startsWith("cinemana:");
}

export function rawCinemanaId(id: string): string {
  return id.replace(/^cinemana:/, "");
}

const searchCache = new Map<string, { at: number; value: Promise<CinemanaSearchItem[]> }>();
// Signing in or out can change what the search finds - start over instead of reusing old answers.
subscribeCinemanaAccount(() => searchCache.clear());

export function searchCinemana(query: string, type?: "movie" | "series"): Promise<CinemanaSearchItem[]> {
  // Keyed on the exact query: matching retries spelling variants (case, a trailing space...) that
  // the source can answer differently, so they mustn't share one cache entry.
  return cachedSearch(searchCache, `${type ?? ""}|${query}`, () => searchCinemanaUncached(query, type));
}

function searchCinemanaUncached(query: string, type?: "movie" | "series"): Promise<CinemanaSearchItem[]> {
  const params = new URLSearchParams({ videoTitle: query });
  if (type) params.set("type", type === "series" ? "series" : "movie");
  return request<CinemanaSearchItem[] | { data?: CinemanaSearchItem[] }>(`/AdvancedSearch?${params.toString()}`).then((value) =>
    asArray(value).map((item) => (type ? { ...item, type } : item))
  );
}

export function fetchCinemanaInfo(id: string): Promise<CinemanaInfo> {
  return request<CinemanaInfo>(`/allVideoInfo/id/${encodeURIComponent(rawCinemanaId(id))}`);
}

export function fetchCinemanaVideos(id: string): Promise<CinemanaVideo[]> {
  return request<CinemanaVideo[] | { data?: CinemanaVideo[] }>(`/transcoddedFiles/id/${encodeURIComponent(rawCinemanaId(id))}`).then(asArray);
}

export function fetchCinemanaEpisodes(id: string): Promise<CinemanaEpisode[]> {
  return request<CinemanaEpisode[] | { data?: CinemanaEpisode[] }>(`/videoSeason/id/${encodeURIComponent(rawCinemanaId(id))}`).then(asArray);
}

export function fetchCinemanaEpisodeVideos(id: string): Promise<CinemanaVideo[]> {
  return fetchCinemanaVideos(id);
}

// The source's own "newly added" lists - films and series (series as their root entry).
export interface CinemanaLatestItem extends CinemanaSearchItem {
  other_title?: string;
}
// `anonymous` (sourceSync) asks as any viewer would: level 0, no account - what it reports to our
// server is shown to every TV, signed in or not.
export async function fetchCinemanaLatest(kind: "movie" | "series", page = 0, options: RequestOptions = {}): Promise<CinemanaLatestItem[]> {
  const method = kind === "series" ? "latestSeries" : "latestMovies";
  const level = options.anonymous ? "0" : await getCinemanaLevel();
  return request<CinemanaLatestItem[] | { data?: CinemanaLatestItem[] }>(`/${method}/level/${level}/itemsPerPage/24/page/${page}`, options).then(asArray);
}

// Settings > Cinemana account > check: the same request asked with and without the account.
export function fetchCinemanaVideosAs(id: string, anonymous: boolean): Promise<CinemanaVideo[]> {
  return request<CinemanaVideo[] | { data?: CinemanaVideo[] }>(`/transcoddedFiles/id/${encodeURIComponent(rawCinemanaId(id))}`, { anonymous }).then(asArray);
}
export function searchCinemanaAs(query: string, anonymous: boolean): Promise<CinemanaSearchItem[]> {
  const params = new URLSearchParams({ videoTitle: query });
  return request<CinemanaSearchItem[] | { data?: CinemanaSearchItem[] }>(`/AdvancedSearch?${params.toString()}`, { anonymous }).then(asArray);
}
