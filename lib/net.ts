import { useSyncExternalStore } from "react";

// Online / offline state shared by the dashboard and the iPhone app's fetch
// layer (mobile/src/api.ts). While offline it keeps pinging the server every
// few seconds and flips back on its own once a ping gets through. The <html>
// element carries data-offline while offline, which greys out everything
// marked .needs-net (app/globals.css).

const PING_EVERY_MS = 5000;
const PING_TIMEOUT_MS = 4000;

let online = true;
const listeners = new Set<() => void>();
let pingUrl = "/api/health";
let rawFetch: typeof fetch | null = null;
let timer: ReturnType<typeof setInterval> | null = null;
let pinging = false;
let started = false;

function apply(next: boolean) {
  if (typeof document !== "undefined") document.documentElement.toggleAttribute("data-offline", !next);
  if (next === online) return;
  online = next;
  if (online) stopPinging();
  else startPinging();
  for (const l of listeners) l();
}

async function ping(reportFailure = false) {
  if (pinging) return;
  pinging = true;
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), PING_TIMEOUT_MS);
  try {
    const r = await (rawFetch ?? fetch)(pingUrl, { cache: "no-store", signal: ctrl.signal });
    if (r.ok) apply(true);
  } catch {
    if (reportFailure) apply(false);
  } finally {
    clearTimeout(t);
    pinging = false;
  }
}

function startPinging() {
  if (timer) return;
  timer = setInterval(ping, PING_EVERY_MS);
}

function stopPinging() {
  if (timer) clearInterval(timer);
  timer = null;
}

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  window.addEventListener("offline", () => apply(false));
  // The OS saying "online" doesn't mean the server is reachable; check.
  window.addEventListener("online", () => ping());
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible" && !online) ping();
  });
  if (!navigator.onLine) apply(false);
}

// For the app's fetch layer: where to ping, and the unpatched fetch to do it with.
export function configureNet(opts: { pingUrl?: string; fetch?: typeof fetch }) {
  if (opts.pingUrl) pingUrl = opts.pingUrl;
  if (opts.fetch) rawFetch = opts.fetch;
  start();
}

export function isOnline() {
  start();
  return online;
}

// Find out now whether the server is reachable (e.g. before signing in,
// when nothing else has tried yet).
export function checkConnection() {
  start();
  return ping(true);
}

// A request failed for lack of a connection (or got through again).
export function reportOffline() {
  start();
  apply(false);
}
export function reportOnline() {
  apply(true);
}

export function onOnlineChange(listener: () => void) {
  start();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function useOnline(): boolean {
  return useSyncExternalStore(onOnlineChange, isOnline, () => true);
}
