import { describe, it, expect } from "vitest";
import { buildReminders, transactionNotifications, reminderId, DEFAULT_NOTIFY_PREFS } from "./notify";

const fmt = (n: number) => `$${n.toFixed(2)}`;
const now = new Date(2026, 11, 20, 10, 0); // Dec 20, 2026, 10:00 local

describe("buildReminders", () => {
  it("schedules paydays every pay period at 8am, from the next one on", () => {
    const r = buildReminders({
      prefs: DEFAULT_NOTIFY_PREFS,
      now,
      fmt,
      payday: { next: new Date(2026, 11, 24), gapDays: 14, takeHome: 1855.7 },
      horizonDays: 30,
    });
    expect(r.map((x) => [x.at.getMonth(), x.at.getDate(), x.at.getHours()])).toEqual([
      [11, 24, 8],
      [0, 7, 8],
    ]);
    expect(r[0].body).toContain("$1855.70");
  });

  it("puts the debt payment day at 9am on the chosen day each month", () => {
    const r = buildReminders({
      prefs: DEFAULT_NOTIFY_PREFS,
      now,
      fmt,
      challenge: { monthlyAmount: 900, payDay: 15, debtFreeDate: "2028-04-15" },
    });
    // Dec 15 has passed, so Jan 15 and Feb 15.
    expect(r.map((x) => [x.at.getMonth(), x.at.getDate(), x.at.getHours()])).toEqual([
      [0, 15, 9],
      [1, 15, 9],
    ]);
    expect(r[0].body).toContain("$900.00");
  });

  it("reminds two days before a bill's due date, and handles short months", () => {
    const r = buildReminders({
      prefs: DEFAULT_NOTIFY_PREFS,
      now,
      fmt,
      bills: [{ id: "visa", label: "Visa", minPayment: 96, dueDay: 31 }],
      horizonDays: 75,
    });
    // Due Dec 31 → remind Dec 29; Jan 31 → Jan 29; Feb 28 (no Feb 31) → Feb 26.
    expect(r.map((x) => [x.at.getMonth(), x.at.getDate()])).toEqual([
      [11, 29],
      [0, 29],
      [1, 26],
    ]);
    expect(r[0].body).toContain("$96.00");
  });

  it("respects switched-off reminders and skips bills with no due day", () => {
    const r = buildReminders({
      prefs: { ...DEFAULT_NOTIFY_PREFS, payday: false, debtDay: false },
      now,
      fmt,
      payday: { next: new Date(2026, 11, 24), gapDays: 14, takeHome: 2000 },
      challenge: { monthlyAmount: 900, payDay: 15, debtFreeDate: null },
      bills: [{ id: "x", label: "Loan", minPayment: 50, dueDay: 0 }],
    });
    expect(r).toEqual([]);
  });

  it("never schedules in the past and stays under iOS's limit", () => {
    const bills = Array.from({ length: 40 }, (_, i) => ({ id: `b${i}`, label: `Bill ${i}`, minPayment: 10, dueDay: (i % 28) + 1 }));
    const r = buildReminders({ prefs: DEFAULT_NOTIFY_PREFS, now, fmt, bills });
    expect(r.length).toBeLessThanOrEqual(60);
    expect(r.every((x) => x.at.getTime() > now.getTime())).toBe(true);
    expect(new Set(r.map((x) => x.id)).size).toBe(r.length);
  });

  it("gives each reminder a stable id, so rescheduling replaces it", () => {
    expect(reminderId("payday:2026-12-24")).toBe(reminderId("payday:2026-12-24"));
    expect(reminderId("payday:2026-12-24")).not.toBe(reminderId("payday:2027-1-7"));
    expect(reminderId("anything")).toBeGreaterThan(0);
    expect(reminderId("anything")).toBeLessThan(2 ** 31);
  });
});

describe("transactionNotifications", () => {
  const t = (description: string, amount: number, kind: string) => ({ description, amount, kind, institution: "RBC" });

  it("lists a few new transactions one by one, skipping transfers", () => {
    const n = transactionNotifications([t("Costco", -120.3, "purchase"), t("ACME PAYROLL", 2100, "income"), t("To savings", -500, "transfer")], fmt);
    expect(n).toEqual([
      { title: "New purchase", body: "$120.30 at Costco (RBC)" },
      { title: "Money in 💰", body: "$2100.00 — ACME PAYROLL (RBC)" },
    ]);
  });

  it("sums up many in one notification", () => {
    const rows = [t("A", -10, "purchase"), t("B", -20, "purchase"), t("C", -5, "purchase"), t("Pay", 2000, "income")];
    expect(transactionNotifications(rows, fmt)).toEqual([{ title: "4 new transactions", body: "3 purchases ($35.00) · $2000.00 in" }]);
  });

  it("says nothing when nothing's new", () => {
    expect(transactionNotifications([], fmt)).toEqual([]);
    expect(transactionNotifications([t("Move", -100, "transfer")], fmt)).toEqual([]);
  });
});
