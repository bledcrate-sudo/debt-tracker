import { useCallback, useEffect, useRef, useState } from "react";
import Dashboard from "@/app/dashboard/Dashboard";
import type { DashboardData } from "@/lib/dashboard-data";
import { checkConnection, onOnlineChange, isOnline, useOnline } from "@/lib/net";
import { DASHBOARD_CACHED, SIGNED_OUT, clearSession, getToken, setToken } from "./api";

// The iPhone app's shell: sign-in, then the same dashboard as the website,
// fed from /api/dashboard (or the copy kept on the phone when offline).

type View =
  | { kind: "loading" }
  | { kind: "signin" }
  | { kind: "no-data" }
  | { kind: "ready"; data: DashboardData; version: number };

// Look again for changes made elsewhere (bank syncs, the website) when the
// app comes back to the front after this long.
const STALE_AFTER_MS = 2 * 60_000;

export default function App() {
  const [view, setView] = useState<View>(() => (getToken() ? { kind: "loading" } : { kind: "signin" }));
  // What the dashboard on screen started from, so a refresh only redraws it
  // when something actually changed.
  const shown = useRef<string | null>(null);
  const lastLoad = useRef(0);

  const load = useCallback(async () => {
    if (!getToken()) return setView({ kind: "signin" });
    lastLoad.current = Date.now();
    const r = await fetch("/api/dashboard");
    if (r.status === 401) {
      clearSession();
      return setView({ kind: "signin" });
    }
    if (!r.ok) {
      // Offline with nothing saved yet (first launch after signing in).
      setView((v) => (v.kind === "ready" ? v : { kind: "no-data" }));
      return;
    }
    const text = await r.text();
    if (text === shown.current) return;
    shown.current = text;
    const data = JSON.parse(text) as DashboardData;
    setView((v) => ({ kind: "ready", data, version: v.kind === "ready" ? v.version + 1 : 0 }));
  }, []);

  useEffect(() => {
    if (getToken()) load();
  }, [load]);

  useEffect(() => {
    const signedOut = () => {
      clearSession();
      shown.current = null;
      setView({ kind: "signin" });
    };
    // The dashboard already shows its own saved changes; keep the baseline
    // in step so they don't count as "something changed elsewhere".
    const cached = (e: Event) => {
      if (shown.current !== null) shown.current = (e as CustomEvent<string>).detail;
    };
    const back = () => {
      if (isOnline() && getToken()) load();
    };
    const visible = () => {
      if (document.visibilityState === "visible" && Date.now() - lastLoad.current > STALE_AFTER_MS) back();
    };
    window.addEventListener(SIGNED_OUT, signedOut);
    window.addEventListener(DASHBOARD_CACHED, cached);
    document.addEventListener("visibilitychange", visible);
    const off = onOnlineChange(back);
    return () => {
      window.removeEventListener(SIGNED_OUT, signedOut);
      window.removeEventListener(DASHBOARD_CACHED, cached);
      document.removeEventListener("visibilitychange", visible);
      off();
    };
  }, [load]);

  if (view.kind === "signin") return <SignIn onSignedIn={load} />;
  if (view.kind === "loading") return <Splash text="Loading…" />;
  if (view.kind === "no-data") return <Splash text="Offline mode. Your data shows up here once the app has been online once. Reconnecting…" />;
  return <Dashboard key={view.version} {...view.data} />;
}

function Splash({ text }: { text: string }) {
  return (
    <main className="min-h-screen grid place-items-center px-6 text-center">
      <div>
        <p className="text-2xl font-bold mb-2">
          Debt<span className="text-red-400">y</span>
        </p>
        <p className="text-neutral-400 text-sm max-w-xs">{text}</p>
      </div>
    </main>
  );
}

function SignIn({ onSignedIn }: { onSignedIn: () => void }) {
  const online = useOnline();
  const [mode, setMode] = useState<"signin" | "register">("signin");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    checkConnection();
  }, []);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy(true);
    try {
      if (mode === "register") {
        const r = await fetch("/api/register", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ email, password, name: name.trim() || undefined }),
        });
        const j = await r.json().catch(() => null);
        if (!r.ok) return setErr(j?.error || "Couldn't create the account");
      }
      const r = await fetch("/api/mobile/session", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      const j = await r.json().catch(() => null);
      if (!r.ok || !j?.token) return setErr(j?.error || "Invalid email or password");
      setToken(j.token);
      onSignedIn();
    } finally {
      setBusy(false);
    }
  }

  const input =
    "w-full px-4 py-3 rounded-xl bg-neutral-800 border border-neutral-700 focus:border-red-500 outline-none";
  return (
    <main className="min-h-screen grid place-items-center px-4 pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]">
      <div className="w-full max-w-md bg-neutral-900/70 backdrop-blur border border-neutral-800 rounded-2xl p-8 shadow-2xl">
        <h1 className="text-3xl font-bold mb-1">{mode === "signin" ? "Welcome back" : "Create account"}</h1>
        <p className="text-neutral-400 mb-6">{mode === "signin" ? "Log in to Debty" : "Start tracking your money"}</p>
        {!online && (
          <p className="mb-4 text-xs text-amber-200 bg-amber-400/10 border border-amber-400/30 rounded-lg px-3 py-2">
            <b>Offline mode</b> · signing in needs internet. Reconnecting…
          </p>
        )}
        <form onSubmit={submit} className="needs-net-form space-y-4">
          {mode === "register" && (
            <input placeholder="Name (optional)" value={name} onChange={(e) => setName(e.target.value)} className={input} />
          )}
          <input
            type="email"
            required
            autoComplete="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            className={input}
          />
          <input
            type="password"
            required
            minLength={mode === "register" ? 6 : undefined}
            autoComplete={mode === "signin" ? "current-password" : "new-password"}
            placeholder="Password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className={input}
          />
          {err && <p className="text-rose-400 text-sm">{err}</p>}
          <button
            disabled={busy}
            className="w-full py-3 rounded-xl bg-gradient-to-b from-red-500 to-red-600 hover:to-red-500 text-neutral-950 font-semibold shadow-lg shadow-red-950/50 transition disabled:opacity-50"
          >
            {busy ? "…" : mode === "signin" ? "Log in" : "Create account"}
          </button>
        </form>
        <p className="text-sm text-neutral-400 mt-6 text-center">
          {mode === "signin" ? "No account? " : "Already have one? "}
          <button
            type="button"
            onClick={() => {
              setMode(mode === "signin" ? "register" : "signin");
              setErr(null);
            }}
            className="text-red-400 hover:underline"
          >
            {mode === "signin" ? "Create one" : "Log in"}
          </button>
        </p>
      </div>
    </main>
  );
}
