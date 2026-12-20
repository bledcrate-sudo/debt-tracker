import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { bearerKey, hashKey } from "@/lib/widget-auth";
import { transactionNotifications } from "@/lib/notify";

export const dynamic = "force-dynamic";

// Called by the iPhone app's background refresh (no login session; the
// phone's own key). Returns notifications for bank transactions synced since
// its last check. The first check only sets the starting point, so turning
// alerts on never floods the phone with old history.
export async function POST(req: Request) {
  const key = bearerKey(req);
  if (!key) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const device = await prisma.notifyDevice.findUnique({ where: { keyHash: hashKey(key) } });
  if (!device) return NextResponse.json({ error: "Unknown device" }, { status: 404 });

  const now = new Date();
  const since = device.lastCheckedAt;
  await prisma.notifyDevice.update({ where: { id: device.id }, data: { lastCheckedAt: now } });
  if (!since || !device.transactions) return NextResponse.json({ notifications: [] });

  const [rows, user] = await Promise.all([
    prisma.bankTransaction.findMany({
      where: { userId: device.userId, createdAt: { gt: since, lte: now } },
      orderBy: { date: "desc" },
      select: { description: true, amount: true, kind: true, institution: true },
      take: 200,
    }),
    prisma.user.findUnique({ where: { id: device.userId }, select: { currency: true } }),
  ]);
  const money = new Intl.NumberFormat("en-CA", { style: "currency", currency: user?.currency ?? "CAD" });
  return NextResponse.json({ notifications: transactionNotifications(rows, (n) => money.format(n)) });
}
