// Estimates one paycheque for an hourly employee working in Yellowknife
// (Northwest Territories), following the CRA's payroll method (T4127
// "Payroll Deductions Formulas", 122nd edition, effective January 1, 2026):
// the pay is annualized, taxed at the annual federal and territorial rates
// less the non-refundable credits, and the result divided back over the pay
// periods. Same approach the CRA's PDOC calculator and payroll software use,
// so the estimate lands close to a real pay stub; the exact figure still
// depends on the employee's TD1 claims and the employer's setup.
//
// The July 1, 2026 (123rd) edition only changed BC, Newfoundland and PEI;
// federal, NWT, CPP and EI values are the January ones below. Update these
// each January.

export const PAY_PERIODS = { weekly: 52, biweekly: 26, semimonthly: 24, monthly: 12 } as const;
export type PayFrequency = keyof typeof PAY_PERIODS;

// --- 2026 constants -------------------------------------------------------
const FED_BRACKETS: [upTo: number, rate: number][] = [
  [58_523, 0.14],
  [117_045, 0.205],
  [181_440, 0.26],
  [258_482, 0.29],
  [Infinity, 0.33],
];
const FED_CREDIT_RATE = 0.14; // lowest federal rate, used for credits
const FED_BPA_MAX = 16_452;
const FED_BPA_MIN = 14_829;
const FED_BPA_PHASE_START = 181_440;
const FED_BPA_PHASE_END = 258_482;
// Canada employment amount: 2025's $1,471 indexed by the 2026 factor (1.02).
const CANADA_EMPLOYMENT_AMOUNT = 1_501;

const NT_BRACKETS: [upTo: number, rate: number][] = [
  [53_003, 0.059],
  [106_009, 0.086],
  [172_346, 0.122],
  [Infinity, 0.1405],
];
const NT_CREDIT_RATE = 0.059;
const NT_BPA = 18_198;

const CPP_RATE = 0.0595;
const CPP_BASE_RATE = 0.0495; // the part that earns a tax credit
const CPP_FIRST_ADDITIONAL_RATE = 0.01; // the part that's deducted from income
const CPP_EXEMPTION = 3_500;
const YMPE = 74_600;
const CPP_MAX = 4_230.45;
const CPP_BASE_MAX = 3_519.45;
const CPP2_RATE = 0.04;
const YAMPE = 85_000;
const CPP2_MAX = 416;

const EI_RATE = 0.0163;
const EI_MAX_INSURABLE = 68_900;
const EI_MAX = 1_123.07;

// NWT payroll tax: 2% of employment income earned in the territory,
// withheld from the employee's pay (unlike provinces' employer-paid
// payroll taxes).
const NT_PAYROLL_TAX_RATE = 0.02;

// Northern residents deduction, claimed on the TD1 for Zone A (Yellowknife):
// $11/day basic + $11/day additional residency amount.
const NORTHERN_DEDUCTION_PER_YEAR = 22 * 365;

// --------------------------------------------------------------------------

export type PaycheckInput = {
  hourlyRate: number;
  overtimeRate: number;
  regularHours: number; // this pay period
  overtimeHours: number; // this pay period
  payFrequency: PayFrequency;
  // Gross earned so far this calendar year before this cheque (the "YTD"
  // line on the last pay stub). Lets CPP, CPP2 and EI stop at their yearly
  // maximums the way real payroll does; 0 assumes none have been reached.
  ytdGross?: number | null;
  // Taken off after tax (benefits, union dues…). Doesn't change the tax.
  otherDeductions?: number;
  // Claimed the northern residents deduction on the TD1.
  northernDeduction?: boolean;
  // Vacation pay as a percent of wages (NWT: 4% for the first five years,
  // 6% after). Default 0.
  vacationRate?: number;
  // true: paid on each cheque (taxed now, like wages). false: saved up and
  // paid when the vacation is taken, so it's not in this cheque.
  vacationOnCheque?: boolean;
};

export type PaycheckEstimate = {
  regularPay: number;
  overtimePay: number;
  vacationPay: number; // paid on this cheque (part of gross)
  savedVacation: number; // set aside for a later vacation (not in this cheque)
  gross: number;
  federalTax: number;
  territorialTax: number;
  cpp: number;
  cpp2: number;
  ei: number;
  payrollTax: number;
  other: number;
  totalDeductions: number;
  net: number;
  cppMaxed: boolean;
  eiMaxed: boolean;
};

const cents = (n: number) => Math.round(n * 100) / 100;
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function progressiveTax(income: number, brackets: [number, number][]): number {
  let tax = 0;
  let from = 0;
  for (const [upTo, rate] of brackets) {
    if (income <= from) break;
    tax += (Math.min(income, upTo) - from) * rate;
    from = upTo;
  }
  return tax;
}

// The federal basic personal amount shrinks for incomes over $181,440.
export function federalBpa(netIncome: number): number {
  if (netIncome <= FED_BPA_PHASE_START) return FED_BPA_MAX;
  if (netIncome >= FED_BPA_PHASE_END) return FED_BPA_MIN;
  const share = (netIncome - FED_BPA_PHASE_START) / (FED_BPA_PHASE_END - FED_BPA_PHASE_START);
  return FED_BPA_MAX - (FED_BPA_MAX - FED_BPA_MIN) * share;
}

export function estimatePaycheck(input: PaycheckInput): PaycheckEstimate {
  const P = PAY_PERIODS[input.payFrequency];
  const regularPay = cents(Math.max(0, input.hourlyRate) * Math.max(0, input.regularHours));
  const overtimePay = cents(Math.max(0, input.overtimeRate) * Math.max(0, input.overtimeHours));
  // Vacation pay is a percentage of wages, overtime included. It's
  // insurable and taxable like wages, so when it's paid on the cheque it's
  // part of gross, and CPP, EI and tax are worked out on the total.
  const wages = cents(regularPay + overtimePay);
  const vacationAmount = cents((wages * Math.max(0, input.vacationRate ?? 0)) / 100);
  const onCheque = input.vacationOnCheque ?? true;
  const vacationPay = onCheque ? vacationAmount : 0;
  const savedVacation = onCheque ? 0 : vacationAmount;
  const gross = cents(wages + vacationPay);
  const ytd = Math.max(0, input.ytdGross ?? 0);
  const other = cents(Math.max(0, input.otherDeductions ?? 0));

  // CPP: 5.95% of pay over the per-period share of the $3,500 exemption,
  // until the yearly maximum. What's already been paid is estimated from
  // year-to-date earnings, spreading the exemption over the cheques so far.
  const chequesSoFar = gross > 0 ? Math.min(P, ytd / gross) : 0;
  const ytdCpp = clamp(CPP_RATE * (Math.min(ytd, YMPE) - (CPP_EXEMPTION * chequesSoFar) / P), 0, CPP_MAX);
  const cppRoom = CPP_MAX - ytdCpp;
  const cpp = cents(clamp(CPP_RATE * (gross - CPP_EXEMPTION / P), 0, cppRoom));
  // CPP2: 4% on earnings between the YMPE and the YAMPE, once the year's
  // earnings pass the YMPE.
  const cpp2Band = Math.max(0, Math.min(ytd + gross, YAMPE) - Math.max(ytd, YMPE));
  const cpp2 = cents(Math.min(CPP2_RATE * cpp2Band, CPP2_MAX));
  // EI: 1.63% of pay, until the yearly maximum.
  const eiRoom = Math.max(0, EI_MAX - EI_RATE * Math.min(ytd, EI_MAX_INSURABLE));
  const ei = cents(Math.min(EI_RATE * gross, eiRoom));
  const payrollTax = cents(NT_PAYROLL_TAX_RATE * gross);

  // Annual taxable income (T4127 "A"): the enhanced part of CPP and all of
  // CPP2 are deducted from income; the northern deduction comes off too.
  const hd = input.northernDeduction ? NORTHERN_DEDUCTION_PER_YEAR : 0;
  const f5 = cpp * (CPP_FIRST_ADDITIONAL_RATE / CPP_RATE) + cpp2;
  const annualIncome = Math.max(0, P * (gross - f5) - hd);

  // Credits use this cheque's contributions annualized (capped at the
  // yearly base maximums), as payroll does — so once CPP/EI stop for the
  // year, tax per cheque edges up slightly.
  const annualBaseCpp = Math.min(P * cpp * (CPP_BASE_RATE / CPP_RATE), CPP_BASE_MAX);
  const annualEi = Math.min(P * ei, EI_MAX);

  const federalCredits =
    FED_CREDIT_RATE *
    (federalBpa(annualIncome + hd) + annualBaseCpp + annualEi + Math.min(annualIncome, CANADA_EMPLOYMENT_AMOUNT));
  const federalAnnual = Math.max(0, progressiveTax(annualIncome, FED_BRACKETS) - federalCredits);

  const territorialCredits = NT_CREDIT_RATE * (NT_BPA + annualBaseCpp + annualEi);
  const territorialAnnual = Math.max(0, progressiveTax(annualIncome, NT_BRACKETS) - territorialCredits);

  const federalTax = cents(federalAnnual / P);
  const territorialTax = cents(territorialAnnual / P);
  const totalDeductions = cents(federalTax + territorialTax + cpp + cpp2 + ei + payrollTax + other);

  return {
    regularPay,
    overtimePay,
    vacationPay,
    savedVacation,
    gross,
    federalTax,
    territorialTax,
    cpp,
    cpp2,
    ei,
    payrollTax,
    other,
    totalDeductions,
    net: cents(gross - totalDeductions),
    cppMaxed: gross > 0 && cppRoom <= 0.005,
    eiMaxed: gross > 0 && eiRoom <= 0.005,
  };
}

// --- Splitting a cheque -----------------------------------------------------
// Divides take-home pay into buckets by percentage (50/15/5/30 by default),
// with every cent placed somewhere.

export const SPLIT_BUCKETS = [
  { key: "mustHaves", label: "Must haves", hint: "Rent, bills, groceries (debt comes off first)" },
  { key: "retirement", label: "Retirement", hint: "RRSP, TFSA, pension" },
  { key: "emergency", label: "Emergency", hint: "Your rainy-day fund" },
  { key: "couldHaves", label: "Could haves", hint: "Fun money — eating out, shopping, trips" },
] as const;
export type SplitKey = (typeof SPLIT_BUCKETS)[number]["key"];
export type SplitPcts = Record<SplitKey, number>;
export const DEFAULT_SPLIT: SplitPcts = { mustHaves: 50, retirement: 15, emergency: 5, couldHaves: 30 };

export type SplitResult = {
  parts: Record<SplitKey, number>;
  totalPct: number;
  placed: number; // sum of the parts
  unplaced: number; // amount − placed (negative when the percentages add up to more than 100)
};

// Works in cents: each part is rounded down, then the leftover cents go to
// the parts that lost the most to rounding, so at 100% the parts add up to
// the amount exactly.
export function splitPaycheck(amount: number, pcts: SplitPcts): SplitResult {
  const keys = SPLIT_BUCKETS.map((b) => b.key);
  const totalPct = keys.reduce((s, k) => s + Math.max(0, pcts[k] || 0), 0);
  const amountCents = Math.max(0, Math.round(amount * 100));
  const exact = keys.map((k) => (amountCents * Math.max(0, pcts[k] || 0)) / 100);
  const cents = exact.map(Math.floor);
  const target = Math.round((amountCents * totalPct) / 100);
  let left = target - cents.reduce((s, c) => s + c, 0);
  const byRemainder = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0 && j < byRemainder.length; j++, left--) cents[byRemainder[j][1]]++;
  const parts = Object.fromEntries(keys.map((k, i) => [k, cents[i] / 100])) as Record<SplitKey, number>;
  const placed = cents.reduce((s, c) => s + c, 0) / 100;
  return { parts, totalPct, placed, unplaced: Math.round((amountCents / 100 - placed) * 100) / 100 };
}

// What a monthly payment costs per cheque: spread over the cheques in a
// year (a $900/mo payment is $415.38 of each biweekly cheque).
export function perCheque(monthly: number, frequency: PayFrequency): number {
  return Math.round(((Math.max(0, monthly) * 12) / PAY_PERIODS[frequency]) * 100) / 100;
}

export type DebtSplitResult = SplitResult & {
  debt: number; // what this cheque sends to debt
  debtShort: number; // how much of the debt payment the cheque can't cover
  afterDebt: number; // what the percentages split
};

// Debt comes off the top, then the percentages split what's left; at 100%
// every cent of the cheque is still placed.
export function splitPaycheckWithDebt(amount: number, debtDue: number, pcts: SplitPcts): DebtSplitResult {
  const amountCents = Math.max(0, Math.round(amount * 100));
  const dueCents = Math.max(0, Math.round(debtDue * 100));
  const debtCents = Math.min(dueCents, amountCents);
  const rest = splitPaycheck((amountCents - debtCents) / 100, pcts);
  const placed = Math.round(debtCents + rest.placed * 100) / 100;
  return {
    ...rest,
    debt: debtCents / 100,
    debtShort: (dueCents - debtCents) / 100,
    afterDebt: (amountCents - debtCents) / 100,
    placed,
    unplaced: Math.round(amountCents - placed * 100) / 100,
  };
}

export type ChequeShares = Record<"debt" | SplitKey, number>;

// Each line's share of the whole cheque, debt included, in whole percents
// that add up to exactly 100 when every dollar is placed (largest
// remainder: round all down, then give the missing points to the lines
// that lost the most). Null when there's nothing to split.
export function chequeShares(amount: number, result: DebtSplitResult): ChequeShares | null {
  if (!(amount > 0)) return null;
  const keys = ["debt", ...SPLIT_BUCKETS.map((b) => b.key)] as ("debt" | SplitKey)[];
  const values = keys.map((k) => (k === "debt" ? result.debt : result.parts[k as SplitKey]));
  const exact = values.map((v) => (v / amount) * 100);
  const whole = exact.map(Math.floor);
  let left = Math.round((result.placed / amount) * 100) - whole.reduce((s, p) => s + p, 0);
  const order = exact.map((v, i) => [v - Math.floor(v), i] as const).sort((a, b) => b[0] - a[0]);
  for (let j = 0; left > 0 && j < order.length; j++, left--) whole[order[j][1]]++;
  return Object.fromEntries(keys.map((k, i) => [k, whole[i]])) as ChequeShares;
}
