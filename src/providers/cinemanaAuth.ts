import { loadJson, saveJson, storageKeys } from "../storage";

// Optional Cinemana account (Settings > Cinemana account). Signing in is done against Shabakaty's own
// account server exactly the way cinemana.shabakaty.com's website does it (OAuth password grant with
// the website's client id). Only the tokens are kept, on this TV alone: the password is sent once to
// account.shabakaty.com and never stored, and nothing here ever goes to our own server.
//
// While signed in, every Cinemana request carries the token (see cinemana.ts request()) and asks for
// the account's own content level instead of the anonymous level 0. If the account stops working
// (password changed, token revoked) the app quietly falls back to anonymous - playback never waits on it.

const TOKEN_URL = "https://account.shabakaty.com/core/connect/token/";
const USERINFO_URL = "https://account.shabakaty.com/core/connect/userinfo/";
const USER_SETTINGS_URL = "https://cinemana.shabakaty.com/api/android/userSettings/lang/";
const SCOPE = "openid earthlink.profile offline_access fileservice";
// The website's own client credentials ("New.Cinemana.id:P@ssword"), base64 - public in its page code.
const CLIENT_AUTH = "Basic TmV3LkNpbmVtYW5hLmlkOlBAc3N3b3Jk";
const REQUEST_TIMEOUT_MS = 20000;
// Refresh a little before the token runs out, not after a request has already failed with it.
const REFRESH_MARGIN_MS = 2 * 60 * 1000;

export interface CinemanaAccount {
  accessToken: string;
  refreshToken: string;
  expiresAt: number;
  // What the viewer typed, shown in Settings - never sent anywhere else.
  username: string;
  displayName?: string;
  // The account's content level (Cinemana's parentalLevelStatus); "0" until read.
  level: string;
}

export type LoginError = "credentials" | "network" | "unknown";

let account: CinemanaAccount | null = null;
let loaded: Promise<void> | null = null;
let refreshing: Promise<CinemanaAccount | null> | null = null;
const listeners = new Set<(a: CinemanaAccount | null) => void>();

function ensureLoaded(): Promise<void> {
  loaded ??= loadJson<CinemanaAccount | null>(storageKeys.cinemanaAccount, null).then((value) => {
    account = value && value.accessToken ? value : null;
  });
  return loaded;
}

function setAccount(next: CinemanaAccount | null) {
  account = next;
  saveJson(storageKeys.cinemanaAccount, next);
  listeners.forEach((fn) => fn(next));
}

export function subscribeCinemanaAccount(fn: (a: CinemanaAccount | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export async function getCinemanaAccount(): Promise<CinemanaAccount | null> {
  await ensureLoaded();
  return account;
}

async function timedFetch(url: string, init: RequestInit): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

function form(values: Record<string, string>): string {
  return Object.entries(values)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}

interface TokenResponse {
  access_token?: string;
  refresh_token?: string;
  expires_in?: number;
}

async function requestToken(values: Record<string, string>): Promise<{ ok: true; token: TokenResponse } | { ok: false; status: number }> {
  const res = await timedFetch(TOKEN_URL, {
    method: "POST",
    headers: { Authorization: CLIENT_AUTH, "Content-Type": "application/x-www-form-urlencoded", Accept: "application/json" },
    body: form({ ...values, scope: SCOPE }),
  });
  if (!res.ok) return { ok: false, status: res.status };
  const token = (await res.json().catch(() => ({}))) as TokenResponse;
  if (!token.access_token) return { ok: false, status: 500 };
  return { ok: true, token };
}

function expiresAtFrom(token: TokenResponse): number {
  const seconds = typeof token.expires_in === "number" && token.expires_in > 0 ? token.expires_in : 3600;
  return Date.now() + seconds * 1000;
}

// The account's content level, read the way the website reads it. Anonymous requests use "0".
async function fetchLevel(accessToken: string, lang: string): Promise<string | null> {
  try {
    const res = await timedFetch(`${USER_SETTINGS_URL}${lang === "en" ? "en" : "ar"}`, { headers: { Authorization: accessToken } });
    if (!res.ok) return null;
    const body = (await res.json().catch(() => null)) as { parentalLevelStatus?: unknown } | null;
    const level = body?.parentalLevelStatus;
    return level != null && /^\d+$/.test(String(level)) ? String(level) : null;
  } catch {
    return null;
  }
}

async function fetchDisplayName(accessToken: string): Promise<string | undefined> {
  try {
    const res = await timedFetch(USERINFO_URL, { method: "POST", headers: { Authorization: `Bearer ${accessToken}` } });
    if (!res.ok) return undefined;
    const info = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    const name = info?.name ?? info?.preferred_username ?? info?.given_name;
    return typeof name === "string" && name.trim() ? name.trim() : undefined;
  } catch {
    return undefined;
  }
}

export async function loginCinemana(username: string, password: string, lang: string): Promise<{ ok: true; account: CinemanaAccount } | { ok: false; error: LoginError }> {
  try {
    const result = await requestToken({ grant_type: "password", username: username.trim(), password });
    if (!result.ok) return { ok: false, error: result.status === 400 || result.status === 401 ? "credentials" : "unknown" };
    const { token } = result;
    const [level, displayName] = await Promise.all([fetchLevel(token.access_token!, lang), fetchDisplayName(token.access_token!)]);
    const next: CinemanaAccount = {
      accessToken: token.access_token!,
      refreshToken: token.refresh_token ?? "",
      expiresAt: expiresAtFrom(token),
      username: username.trim(),
      displayName,
      level: level ?? "0",
    };
    await ensureLoaded();
    setAccount(next);
    return { ok: true, account: next };
  } catch {
    return { ok: false, error: "network" };
  }
}

export async function logoutCinemana(): Promise<void> {
  await ensureLoaded();
  setAccount(null);
}

// Re-reads the account's level (Settings shows it, and the check uses it).
export async function refreshCinemanaLevel(lang: string): Promise<string | null> {
  const token = await getCinemanaToken();
  if (!token || !account) return null;
  const level = await fetchLevel(token, lang);
  if (level != null && level !== account.level) setAccount({ ...account, level });
  return level;
}

async function refresh(current: CinemanaAccount): Promise<CinemanaAccount | null> {
  if (!current.refreshToken) {
    setAccount(null);
    return null;
  }
  try {
    const result = await requestToken({ grant_type: "refresh_token", refresh_token: current.refreshToken });
    if (!result.ok) {
      // The account server refused the refresh token (revoked, password changed): signed out.
      if (result.status === 400 || result.status === 401) setAccount(null);
      return result.status === 400 || result.status === 401 ? null : current;
    }
    const next: CinemanaAccount = {
      ...current,
      accessToken: result.token.access_token!,
      refreshToken: result.token.refresh_token ?? current.refreshToken,
      expiresAt: expiresAtFrom(result.token),
    };
    setAccount(next);
    return next;
  } catch {
    // Offline or the account server is down - keep the old token and let the request try with it.
    return current;
  }
}

// The token to send with a Cinemana request, refreshed first when it is about to run out; null when
// not signed in.
export async function getCinemanaToken(): Promise<string | null> {
  await ensureLoaded();
  const current = account;
  if (!current) return null;
  if (Date.now() < current.expiresAt - REFRESH_MARGIN_MS) return current.accessToken;
  refreshing ??= refresh(current).finally(() => {
    refreshing = null;
  });
  return (await refreshing)?.accessToken ?? null;
}

// The level to put in Cinemana's list requests: the account's own, or "0" when not signed in.
export async function getCinemanaLevel(): Promise<string> {
  await ensureLoaded();
  return account?.level ?? "0";
}

// A request answered 401 with the current token: try one refresh. Returns the new token, or null.
export async function onCinemanaUnauthorized(sentToken: string): Promise<string | null> {
  await ensureLoaded();
  const current = account;
  if (!current || current.accessToken !== sentToken) return current?.accessToken ?? null;
  refreshing ??= refresh({ ...current, expiresAt: 0 }).finally(() => {
    refreshing = null;
  });
  const next = await refreshing;
  return next && next.accessToken !== sentToken ? next.accessToken : null;
}
