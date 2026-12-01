import AsyncStorage from "@react-native-async-storage/async-storage";
import { API_BASE } from "./api";
import { loadJson, saveJson, storageKeys } from "./storage";

// The app's own account (Settings > Account): a username and a 4-digit PIN. The server (backend
// apps/backend/src/viewer) keeps the viewer's lists so they come back on another TV or after a
// reinstall - see accountSync.ts. Only the session token is kept on this TV, never the PIN.

export interface ViewerAccount {
  token: string;
  username: string;
}

export type AccountError = "taken" | "wrong" | "locked" | "invalidUsername" | "invalidPin" | "busy" | "network";

let account: ViewerAccount | null = null;
let loaded: Promise<void> | null = null;
const listeners = new Set<(a: ViewerAccount | null) => void>();

function ensureLoaded(): Promise<void> {
  loaded ??= loadJson<ViewerAccount | null>(storageKeys.viewerAccount, null).then((v) => {
    account = v && v.token ? v : null;
  });
  return loaded;
}

// The optional Cinemana sign-in of v247-v249 was removed; its saved token is dropped once.
AsyncStorage.removeItem("cinemana.account").catch(() => {});

function setAccount(next: ViewerAccount | null) {
  account = next;
  saveJson(storageKeys.viewerAccount, next);
  listeners.forEach((fn) => fn(next));
}

export async function getViewerAccount(): Promise<ViewerAccount | null> {
  await ensureLoaded();
  return account;
}

export function subscribeViewerAccount(fn: (a: ViewerAccount | null) => void): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

const TIMEOUT_MS = 60000; // the free server can take ~45s to wake up

async function call(method: string, path: string, body?: unknown, token?: string): Promise<{ status: number; data: any }> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS);
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (token) headers["x-viewer-token"] = token;
    const res = await fetch(`${API_BASE}${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body), signal: controller.signal });
    const json = res.status === 204 ? null : await res.json().catch(() => null);
    // The server wraps its answers as { success, data }.
    return { status: res.status, data: json && typeof json === "object" && "data" in json ? json.data : json };
  } finally {
    clearTimeout(timer);
  }
}

function errorFor(status: number): AccountError {
  if (status === 409) return "taken";
  if (status === 401) return "wrong";
  if (status === 423) return "locked";
  if (status === 429) return "busy";
  return "network";
}

export const USERNAME_PATTERN = /^[\p{L}\p{N}_.-]{3,24}$/u;

async function signIn(kind: "register" | "login", username: string, pin: string): Promise<{ ok: true } | { ok: false; error: AccountError }> {
  const name = username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(name)) return { ok: false, error: "invalidUsername" };
  if (!/^\d{4}$/.test(pin)) return { ok: false, error: "invalidPin" };
  try {
    const res = await call("POST", `/viewer/${kind}`, { username: name, pin });
    // Errors come back as { success: false, error: { code, message } }.
    if (res.status === 400) return { ok: false, error: String(res.data?.error?.message ?? "").includes("PIN") ? "invalidPin" : "invalidUsername" };
    if (res.status !== 200 || !res.data?.token) return { ok: false, error: errorFor(res.status) };
    await ensureLoaded();
    setAccount({ token: res.data.token, username: res.data.username ?? name });
    return { ok: true };
  } catch {
    return { ok: false, error: "network" };
  }
}

export const registerViewer = (username: string, pin: string) => signIn("register", username, pin);
export const loginViewer = (username: string, pin: string) => signIn("login", username, pin);

export async function logoutViewer(): Promise<void> {
  await ensureLoaded();
  const token = account?.token;
  setAccount(null);
  if (token) call("POST", "/viewer/logout", undefined, token).catch(() => {});
}

// A session the server no longer knows (401) signs this TV out.
function checkSession(status: number) {
  if (status === 401 && account) setAccount(null);
}

export async function fetchViewerData(): Promise<{ data: unknown; updatedAt: string | null } | null> {
  await ensureLoaded();
  if (!account) return null;
  const res = await call("GET", "/viewer/data", undefined, account.token);
  checkSession(res.status);
  if (res.status !== 200) throw new Error(`viewer data ${res.status}`);
  return { data: res.data?.data ?? null, updatedAt: res.data?.updatedAt ?? null };
}

export async function saveViewerData(data: unknown): Promise<void> {
  await ensureLoaded();
  if (!account) return;
  const res = await call("PUT", "/viewer/data", { data }, account.token);
  checkSession(res.status);
  if (res.status !== 200) throw new Error(`viewer data ${res.status}`);
}
