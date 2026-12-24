// GET requests to our own server. React Native's fetch has no time limit of its own, and the free
// server answers with an HTML error page (or not at all) while it wakes up - one such moment used to
// leave a list loading forever, or fail it outright. Each request now has a time limit and is
// repeated when the failure is one that passes by itself.

// Long enough for a big answer on a slow line; the server can take ~45s to wake, which the repeats cover.
const ATTEMPT_TIMEOUT_MS = 35000;
const RETRY_DELAYS_MS = [1000, 3000];

export class HttpError extends Error {
  // True for an answer that repeating the request won't change (not found, bad request...).
  readonly final: boolean;
  constructor(message: string, readonly status: number) {
    super(message);
    this.final = status >= 400 && status < 500 && status !== 408;
  }
}

async function attempt<T>(url: string): Promise<T> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), ATTEMPT_TIMEOUT_MS);
  try {
    const res = await fetch(url, { signal: controller.signal });
    // An HTML error page isn't JSON - the status below then says what happened.
    const body = await res.json().catch(() => null);
    if (!res.ok) throw new HttpError(body?.error?.message || `API error ${res.status}`, res.status);
    if (!body?.success) throw new Error(body?.error?.message || "Unreadable answer");
    return body as T;
  } finally {
    clearTimeout(timer);
  }
}

async function withRetries<T>(url: string): Promise<T> {
  for (let i = 0; ; i++) {
    try {
      return await attempt<T>(url);
    } catch (err) {
      if (i >= RETRY_DELAYS_MS.length || (err instanceof HttpError && err.final)) throw err;
      await new Promise<void>((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[i]));
    }
  }
}

// The same address asked for twice at the same moment (launch + "app became active") is one request.
const inFlight = new Map<string, Promise<unknown>>();

export function getJson<T>(url: string): Promise<T> {
  const running = inFlight.get(url);
  if (running) return running as Promise<T>;
  const request = withRetries<T>(url).finally(() => inFlight.delete(url));
  inFlight.set(url, request);
  return request;
}
