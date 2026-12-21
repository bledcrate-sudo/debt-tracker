import type { CapacitorConfig } from "@capacitor/cli";

// The app ships its own copy of the UI (mobile/, built into mobile/dist by
// `npm run build:mobile`) so it opens and works offline; it only talks to the
// server (VITE_API_BASE at build time) for data. CAP_LIVE_URL points the app
// at a dev server instead, for trying changes on a phone without rebuilding.
const live = process.env.CAP_LIVE_URL;

const config: CapacitorConfig = {
  appId: "com.debttracker.app",
  appName: "Debty",
  webDir: "mobile/dist",
  ...(live ? { server: { url: live, cleartext: live.startsWith("http:") } } : {}),
  ios: {
    contentInset: "automatic",
    backgroundColor: "#0a0a0a",
    limitsNavigationsToAppBoundDomains: false,
  },
};

export default config;
