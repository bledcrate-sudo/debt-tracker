// Notifications for the iPhone app. A sideloaded app (free Apple ID) can't
// receive server push, which needs Apple's push entitlement, so Debty uses
// two things a free signing allows:
//   1. Reminders scheduled on the phone ahead of time (payday, debt payment
//      day, bills due). iOS shows them on time even with the app closed.
//   2. A background refresh iOS runs now and then, which asks the server for
//      transactions synced since the last check and shows them.
// This module decides what to say and when; the native side just delivers.

export type NotifyPrefs = { payday: boolean; debtDay: boolean; bills: boolean; transactions: boolean };
export const DEFAULT_NOTIFY_PREFS: NotifyPrefs = { payday: true, debtDay: true, bills: true, transactions: true };

export type Reminder = { id: number; title: string; body: string; at: Date };

// iOS keeps at most 64 pending local notifications per app.
const MAX_REMINDERS = 60;
const DAY = 86400_000;

// A stable positive 31-bit id per reminder, so rescheduling replaces rather
// than duplicates (the native plugin wants int ids).
export function reminderId(key: string): number {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  return (h >>> 1) || 1;
}

const atHour = (d: Date, hour: number) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), hour, 0, 0, 0);
const dayInMonth = (year: number, month: number, day: number) =>
  new Date(year, month, Math.min(day, new Date(year, month + 1, 0).getDate()));
const dayKey = (d: Date) => `${d.getFullYear()}-${d.getMonth() + 1}-${d.getDate()}`;

export function buildReminders(input: {
  prefs: NotifyPrefs;
  now: Date;
  fmt: (n: number) => string;
  payday?: { next: Date; gapDays: number | null; takeHome: number | null } | null;
  challenge?: { monthlyAmount: number; payDay: number; debtFreeDate: string | null } | null;
  bills?: { id: string; label: string; minPayment: number; dueDay: number }[];
  horizonDays?: number;
}): Reminder[] {
  const { prefs, now, fmt } = input;
  const until = now.getTime() + (input.horizonDays ?? 60) * DAY;
  const inWindow = (d: Date) => d.getTime() > now.getTime() && d.getTime() <= until;
  const out: Reminder[] = [];

  if (prefs.payday && input.payday) {
    const { next, gapDays, takeHome } = input.payday;
    for (let k = 0; k < 12; k++) {
      if (k > 0 && !gapDays) break;
      const day = new Date(next.getTime() + k * (gapDays ?? 0) * DAY);
      const at = atHour(day, 8);
      if (at.getTime() > until) break;
      if (!inWindow(at)) continue;
      out.push({
        id: reminderId(`payday:${dayKey(day)}`),
        title: "Payday 💰",
        body: takeHome && takeHome > 0 ? `About ${fmt(takeHome)} take-home today. Open Debty to split it.` : "Your pay should land today.",
        at,
      });
    }
  }

  if (prefs.debtDay && input.challenge && input.challenge.monthlyAmount > 0) {
    const { monthlyAmount, payDay, debtFreeDate } = input.challenge;
    const free = debtFreeDate ? new Date(`${debtFreeDate}T12:00:00`) : null;
    for (let m = 0; m < 3; m++) {
      const day = dayInMonth(now.getFullYear(), now.getMonth() + m, payDay);
      const at = atHour(day, 9);
      if (!inWindow(at)) continue;
      out.push({
        id: reminderId(`debtday:${dayKey(day)}`),
        title: "Debt payment day",
        body:
          `Put ${fmt(monthlyAmount)} toward your debt today.` +
          (free ? ` You're on track to be debt-free ${free.toLocaleDateString(undefined, { month: "short", year: "numeric" })}.` : ""),
        at,
      });
    }
  }

  if (prefs.bills) {
    for (const b of input.bills ?? []) {
      if (!(b.minPayment > 0) || !(b.dueDay >= 1)) continue;
      for (let m = 0; m < 3; m++) {
        const due = dayInMonth(now.getFullYear(), now.getMonth() + m, b.dueDay);
        const at = atHour(new Date(due.getTime() - 2 * DAY), 9);
        if (!inWindow(at)) continue;
        out.push({
          id: reminderId(`bill:${b.id}:${dayKey(due)}`),
          title: `${b.label} due ${due.toLocaleDateString(undefined, { weekday: "long" })}`,
          body: `Minimum payment of ${fmt(b.minPayment)} is due in 2 days.`,
          at,
        });
      }
    }
  }

  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(0, MAX_REMINDERS);
}

// What to say about transactions synced since the last background check:
// each one when there are a few, one summary when there are many.
export function transactionNotifications(
  rows: { description: string; amount: number; kind: string; institution: string | null }[],
  fmt: (n: number) => string
): { title: string; body: string }[] {
  const shown = rows.filter((r) => r.kind !== "transfer");
  if (shown.length === 0) return [];
  if (shown.length <= 3) {
    return shown.map((r) => {
      const where = r.institution ? ` (${r.institution})` : "";
      if (r.kind === "income") return { title: "Money in 💰", body: `${fmt(r.amount)} — ${r.description}${where}` };
      if (r.kind === "purchase") return { title: "New purchase", body: `${fmt(-r.amount)} at ${r.description}${where}` };
      return r.amount > 0
        ? { title: "Money received", body: `${fmt(r.amount)} — ${r.description}${where}` }
        : { title: "Money sent", body: `${fmt(-r.amount)} — ${r.description}${where}` };
    });
  }
  const spent = shown.filter((r) => r.kind === "purchase");
  const income = shown.filter((r) => r.kind === "income");
  const parts = [
    spent.length ? `${spent.length} purchase${spent.length === 1 ? "" : "s"} (${fmt(spent.reduce((s, r) => s - r.amount, 0))})` : "",
    income.length ? `${fmt(income.reduce((s, r) => s + r.amount, 0))} in` : "",
  ].filter(Boolean);
  return [{ title: `${shown.length} new transactions`, body: parts.length ? parts.join(" · ") : "Open Debty to see them." }];
}
