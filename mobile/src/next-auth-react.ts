import { SIGNED_OUT, clearSession } from "./api";

// Stands in for next-auth/react in the iPhone app (see vite.config.ts): the
// dashboard's "Sign out" ends the app's token session instead of the
// website's cookie one.
export async function signOut(_opts?: { callbackUrl?: string }) {
  await fetch("/api/mobile/session", { method: "DELETE" }).catch(() => null);
  clearSession();
  window.dispatchEvent(new Event(SIGNED_OUT));
}
