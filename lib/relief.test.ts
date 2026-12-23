import { describe, expect, it } from "vitest";
import { averageApr, monthlyPayment, reliefOptions, startingAmount } from "./relief";

describe("reliefOptions", () => {
  it("$56,000 over 5 years", () => {
    const r = reliefOptions(56_000);
    expect(r.months).toBe(60);
    expect(r.proposal).toEqual({ total: 11_200, monthly: 187, saved: 44_800, savedMonthly: 747 });
    expect(r.consolidation).toEqual({ total: 74_741, monthly: 1_246 });
    expect(r.nothing).toEqual({ total: 87_160, monthly: 1_453 });
  });
  it("uses your own rate and proposal share", () => {
    const r = reliefOptions(10_000, { currentApr: 22.99, proposalPct: 30 });
    expect(r.proposal.total).toBe(3_000);
    expect(r.proposal.saved).toBe(7_000);
    expect(r.nothing.monthly).toBe(282);
  });
  it("zero debt and zero interest", () => {
    expect(reliefOptions(0).nothing).toEqual({ total: 0, monthly: 0 });
    expect(monthlyPayment(1200, 0, 12)).toBe(100);
  });
});

describe("averageApr / startingAmount", () => {
  it("weights by balance and skips debts without a rate", () => {
    expect(averageApr([{ amount: 3000, apr: 20 }, { amount: 1000, apr: 8 }, { amount: 5000 }])).toBe(17);
    expect(averageApr([{ amount: 5000, apr: null }])).toBeNull();
  });
  it("rounds and clamps the slider start", () => {
    expect(startingAmount(14_520)).toBe(14_500);
    expect(startingAmount(0)).toBe(25_000);
    expect(startingAmount(400)).toBe(1_000);
    expect(startingAmount(900_000)).toBe(250_000);
  });
});
