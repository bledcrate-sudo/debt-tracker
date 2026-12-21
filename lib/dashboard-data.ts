import { prisma } from "./prisma";
import { getBankBalance } from "./bank-balance";

// Everything the dashboard starts with. The website's page renders it on the
// server; the iPhone app fetches it from /api/dashboard (and keeps a copy for
// offline mode).
export async function loadDashboard(userId: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true, name: true, currency: true, balanceAdjustment: true, debtSharePct: true },
  });
  if (!user) return null;
  const bank = await getBankBalance(userId);
  const budgetItems = await prisma.budgetItem.findMany({
    where: { userId },
    orderBy: [{ sortOrder: "asc" }, { createdAt: "asc" }],
    select: { id: true, label: true, amount: true, keywords: true },
  });
  const entries = await prisma.entry.findMany({
    where: { userId },
    orderBy: { createdAt: "desc" },
    include: {
      payments: true,
      debtPayments: { orderBy: { paidAt: "desc" } },
      bankTransactions: { select: { institution: true, account: true }, take: 1 },
    },
  });
  return {
    initialEntries: entries.map(({ bankTransactions, ...e }) => ({
      ...e,
      source: bankTransactions[0] ?? null,
      createdAt: e.createdAt.toISOString(),
      sourceKind: e.sourceKind,
      debtEntryId: e.debtEntryId,
      payments: e.payments.map((p) => ({
        month: p.month,
        fromBalance: p.fromBalance,
        debtEntryId: p.debtEntryId,
      })),
      debtPayments: e.debtPayments.map((p) => ({
        id: p.id,
        amount: p.amount,
        kind: p.kind,
        fromBalance: p.fromBalance,
        note: p.note,
        paidAt: p.paidAt.toISOString(),
      })),
    })),
    userEmail: user.email,
    userName: user.name ?? null,
    userCurrency: user.currency ?? "USD",
    userBalanceAdjustment: user.balanceAdjustment ?? 0,
    initialBank: bank,
    initialBudgetItems: budgetItems,
    userDebtSharePct: user.debtSharePct ?? 50,
  };
}

export type DashboardData = NonNullable<Awaited<ReturnType<typeof loadDashboard>>>;
