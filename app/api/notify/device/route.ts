import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { currentUserId } from "@/lib/session";
import { hashKey } from "@/lib/widget-auth";

const schema = z.object({
  key: z.string().regex(/^[0-9a-f]{64}$/i),
  prefs: z
    .object({ payday: z.boolean(), debtDay: z.boolean(), bills: z.boolean(), transactions: z.boolean() })
    .partial()
    .optional(),
});

// The signed-in iPhone app registers itself (its own random key, made by the
// native side) so background refresh can fetch its notifications, and saves
// which notifications it wants. Returns the phone's settings.
export async function POST(req: Request) {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid device" }, { status: 400 });
  const keyHash = hashKey(parsed.data.key.toLowerCase());
  const prefs = parsed.data.prefs ?? {};
  const device = await prisma.notifyDevice.upsert({
    where: { keyHash },
    // A key seen under another account (signed out and in as someone else)
    // moves to the signed-in one.
    create: { keyHash, userId, ...prefs },
    update: { userId, ...prefs },
  });
  return NextResponse.json({
    payday: device.payday,
    debtDay: device.debtDay,
    bills: device.bills,
    transactions: device.transactions,
  });
}
