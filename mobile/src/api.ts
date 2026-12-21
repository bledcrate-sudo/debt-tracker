import { configureNet, isOnline, reportOffline, reportOnline } from "@/lib/net";

// The iPhone app's fetch layer. The dashboard code calls fetch("/api/…") the
// same as on the website; here those calls go to the server (API_BASE) with
// the app's bearer token, and every successful read is kept on the phone so
// the app still opens and shows your data with no connection. Offline, reads
// come from that copy and writes are refused with a 503 the dashboard shows
// as an error (their buttons are greyed out anyway; see lib/net.ts).

export const API_BASE = (import.meta.env.VITE_API_BASE || "https://debt-tracker-rho-eight.vercel.app").replace(/\/+$/, "");

const TOKEN_KEY = "debty:token";
const CACHE_PREFIX = "debty:cache:";
export const SIGNED_OUT = "debty:signed-out";
export const DASHBOARD_CACHED = "debty:dashboard-cached";

const READ_TIMEOUT_MS = 15_000;
const WRITE_TIMEOUT_MS = 30_000;

const rawFetch: typeof fetch = window.fetch.bind(window);

export function getToken(): string | null {
  try {
    return localStorage.getItem(TOKEN_KEY);
  } catch {
    return null;
  }
}

export function setToken(token: string) {
  localStorage.setItem(TOKEN_KEY, token);
}

// Signing out forgets the token and everything kept for offline mode.
export function clearSession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    for (const k of Object.keys(localStorage)) if (k.startsWith(CACHE_PREFIX)) localStorage.removeItem(k);
  } catch {
    // nothing to clear
  }
}

type Cached = { body: string; at: number };

function readCache(key: string): Cached | null {
  try {
    const v = localStorage.getItem(CACHE_PREFIX + key);
    return v ? (JSON.parse(v) as Cached) : null;
  } catch {
    return null;
  }
}

function writeCache(key: string, body: string) {
  const value = JSON.stringify({ body, at: Date.now() } satisfies Cached);
  try {
    localStorage.setItem(CACHE_PREFIX + key, value);
  } catch {
    // Storage full: drop the oldest copies (other than the dashboard's) and retry once.
    try {
      const keys = Object.keys(localStorage)
        .filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_PREFIX + "/api/dashboard")
        .map((k) => ({ k, at: (JSON.parse(localStorage.getItem(k) || "{}") as Cached).at ?? 0 }))
        .sort((a, b) => a.at - b.at);
      for (const { k } of keys.slice(0, Math.max(1, Math.ceil(keys.length / 2)))) localStorage.removeItem(k);
      localStorage.setItem(CACHE_PREFIX + key, value);
    } catch {
      // give up on caching this one
    }
  }
  if (key === "/api/dashboard") window.dispatchEvent(new CustomEvent(DASHBOARD_CACHED, { detail: body }));
}

function cachedKeys(): string[] {
  try {
    return Object.keys(localStorage)
      .filter((k) => k.startsWith(CACHE_PREFIX))
      .map((k) => k.slice(CACHE_PREFIX.length));
  } catch {
    return [];
  }
}

export function cachedAt(key: string): number | null {
  return readCache(key)?.at ?? null;
}

function json(body: string, status: number, extra: Record<string, string> = {}) {
  return new Response(body, { status, headers: { "content-type": "application/json", ...extra } });
}

function offlineResponse() {
  return json(
    JSON.stringify({ error: "Offline mode: this needs internet. It'll work again once you're back online." }),
    503,
    { "x-debty-offline": "1" }
  );
}

function fromCache(key: string): Response | null {
  const c = readCache(key);
  return c ? json(c.body, 200, { "x-debty-cached-at": String(c.at) }) : null;
}

// After a change is saved, refresh the saved copies it could have made stale
// (the start-up data, and reads under the same /api/<section>), so the app
// opens with it next time even if that's offline.
let refreshTimer: ReturnType<typeof setTimeout> | null = null;
const staleSections = new Set<string>();
function refreshAfterWrite(path: string) {
  const section = path.split("?")[0].split("/").slice(0, 3).join("/");
  staleSections.add(section);
  if (refreshTimer) clearTimeout(refreshTimer);
  refreshTimer = setTimeout(() => {
    refreshTimer = null;
    const sections = [...staleSections];
    staleSections.clear();
    const keys = new Set(["/api/dashboard"]);
    for (const k of cachedKeys()) if (sections.some((s) => k === s || k.startsWith(s + "/") || k.startsWith(s + "?"))) keys.add(k);
    for (const k of keys) apiFetch(k).catch(() => {});
  }, 1500);
}

export async function apiFetch(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
  const path = typeof input === "string" ? input : input instanceof URL ? input.href : null;
  if (!path || !path.startsWith("/api/")) return rawFetch(input, init);

  const method = (init?.method || "GET").toUpperCase();
  const isRead = method === "GET";
  const headers = new Headers(init?.headers);
  const token = getToken();
  if (token) headers.set("authorization", `Bearer ${token}`);

  if (!isOnline()) return (isRead && fromCache(path)) || offlineResponse();

  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), isRead ? READ_TIMEOUT_MS : WRITE_TIMEOUT_MS);
  init?.signal?.addEventListener("abort", () => ctrl.abort());
  let res: Response;
  try {
    res = await rawFetch(API_BASE + path, { ...init, headers, signal: ctrl.signal, credentials: "omit" });
  } catch (e) {
    if (init?.signal?.aborted) throw e;
    reportOffline();
    return (isRead && fromCache(path)) || offlineResponse();
  } finally {
    clearTimeout(timer);
  }
  reportOnline();

  if (res.status === 401 && token && !path.startsWith("/api/mobile/session")) {
    window.dispatchEvent(new Event(SIGNED_OUT));
  }
  if (isRead && res.ok && (res.headers.get("content-type") || "").includes("application/json")) {
    writeCache(path, await res.clone().text());
  }
  if (!isRead && res.ok && !path.startsWith("/api/mobile/")) refreshAfterWrite(path);
  return res;
}

export function installApi() {
  configureNet({ pingUrl: API_BASE + "/api/health", fetch: rawFetch });
  window.fetch = apiFetch as typeof fetch;
}
