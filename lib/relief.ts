// "What are my options?" for a debt amount: a consumer proposal (a legal deal
// in Canada, through a Licensed Insolvency Trustee, to repay part of your
// unsecured debt interest-free over up to 5 years), a consolidation loan, or
// carrying on as you are. Every option is paid off over the same term so the
// totals compare like for like. Rough estimates only.

export type ReliefSettings = {
  years: number; // repayment term, all options
  proposalPct: number; // share of the debt a proposal repays (20% is a common estimate)
  consolidationApr: number; // % a year
  currentApr: number; // % a year you're paying now
};

export const DEFAULT_RELIEF: ReliefSettings = { years: 5, proposalPct: 20, consolidationApr: 12, currentApr: 19 };

export const RELIEF_MIN = 1_000;
// Consumer proposals cover up to $250,000 of debt (mortgage on your home excluded).
export const RELIEF_MAX = 250_000;
export const RELIEF_STEP = 500;

export type ReliefOption = { total: number; monthly: number };
export type ReliefResult = {
  months: number;
  proposal: ReliefOption & { saved: number; savedMonthly: number };
  consolidation: ReliefOption;
  nothing: ReliefOption;
};

// Level monthly payment that clears `principal` in `months` at `apr`% a year.
export function monthlyPayment(principal: number, apr: number, months: number): number {
  if (principal <= 0 || months <= 0) return 0;
  const r = apr / 1200;
  if (r <= 0) return principal / months;
  return (principal * r) / (1 - Math.pow(1 + r, -months));
}

export function reliefOptions(debt: number, settings: Partial<ReliefSettings> = {}): ReliefResult {
  const s = { ...DEFAULT_RELIEF, ...settings };
  const months = Math.max(1, Math.round(s.years * 12));
  const amount = Math.max(0, debt);
  const option = (principal: number, apr: number): ReliefOption => {
    const monthly = monthlyPayment(principal, apr, months);
    return { total: Math.round(monthly * months), monthly: Math.round(monthly) };
  };
  const repaid = (amount * Math.min(100, Math.max(0, s.proposalPct))) / 100;
  const proposal = option(repaid, 0);
  const saved = Math.round(amount - repaid);
  return {
    months,
    proposal: { ...proposal, saved, savedMonthly: Math.round(saved / months) },
    consolidation: option(amount, s.consolidationApr),
    nothing: option(amount, s.currentApr),
  };
}

// Balance-weighted interest rate of the debts that have one, or null.
export function averageApr(debts: { amount: number; apr?: number | null }[]): number | null {
  const withApr = debts.filter((d) => d.amount > 0 && d.apr != null && d.apr > 0);
  const total = withApr.reduce((s, d) => s + d.amount, 0);
  if (total <= 0) return null;
  return Math.round((withApr.reduce((s, d) => s + d.amount * (d.apr ?? 0), 0) / total) * 10) / 10;
}

// The slider's starting point: your debt, rounded to the step and kept in range.
export function startingAmount(totalDebt: number): number {
  if (!(totalDebt > 0)) return 25_000;
  return Math.min(RELIEF_MAX, Math.max(RELIEF_MIN, Math.round(totalDebt / RELIEF_STEP) * RELIEF_STEP));
}
