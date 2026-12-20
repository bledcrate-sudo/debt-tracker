import { Capacitor, registerPlugin } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";
import type { NotifyPrefs, Reminder } from "./notify";

// Native side: ios-extras/App/DebtyNotifyPlugin.swift.
const DebtyNotify = registerPlugin<{ deviceKey(): Promise<{ key: string }> }>("DebtyNotify");

// Fired when the alert settings change, so the dashboard reschedules.
export const NOTIFY_PREFS_CHANGED = "debty:notify-prefs-changed";

// True inside an iPhone app build that has the notifications plugin (not in
// a browser, and not in builds from before it was added).
export const canNotify = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("LocalNotifications");
const canRegister = () => Capacitor.isNativePlatform() && Capacitor.isPluginAvailable("DebtyNotify");

export async function notifyPermission(): Promise<"granted" | "denied" | "prompt"> {
  if (!canNotify()) return "denied";
  const p = await LocalNotifications.checkPermissions();
  return p.display === "granted" ? "granted" : p.display === "denied" ? "denied" : "prompt";
}

export async function requestNotifyPermission(): Promise<boolean> {
  if (!canNotify()) return false;
  const p = await LocalNotifications.requestPermissions();
  return p.display === "granted";
}

// Registers this phone with the server (for new-transaction alerts during
// background refresh) and saves/reads its alert settings.
export async function registerDevice(prefs?: Partial<NotifyPrefs>): Promise<NotifyPrefs | null> {
  if (!canRegister()) return null;
  const { key } = await DebtyNotify.deviceKey();
  const r = await fetch("/api/notify/device", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ key, prefs }),
  });
  return r.ok ? r.json() : null;
}

// Replaces every pending reminder with this list (Debty is the only thing
// scheduling notifications in the app).
export async function scheduleReminders(reminders: Reminder[]) {
  if (!canNotify()) return;
  const pending = (await LocalNotifications.getPending()).notifications.filter((n) => n.id !== TEST_ID);
  if (pending.length) await LocalNotifications.cancel({ notifications: pending.map((n) => ({ id: n.id })) });
  if (!reminders.length) return;
  await LocalNotifications.schedule({
    notifications: reminders.map((r) => ({
      id: r.id,
      title: r.title,
      body: r.body,
      schedule: { at: r.at, allowWhileIdle: true },
    })),
  });
}

const TEST_ID = 1;

export async function sendTestNotification() {
  if (!canNotify()) return;
  await LocalNotifications.schedule({
    notifications: [
      {
        id: TEST_ID,
        title: "Debty notifications are on ✅",
        body: "You'll get payday, debt payment and bill reminders here.",
        schedule: { at: new Date(Date.now() + 5000), allowWhileIdle: true },
      },
    ],
  });
}
