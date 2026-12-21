import { randomBytes } from "crypto";
import { prisma } from "./prisma";
import { hashKey } from "./widget-auth";

// The iPhone app's sign-in. It runs its own bundled copy of the dashboard
// (served from capacitor://localhost, not the website), so the website's
// cookie session doesn't reach it; it sends `Authorization: Bearer dm_…`
// instead. Tokens are random, stored only as SHA-256, and dropped after a
// long stretch unused or when the app signs out.
export const TOKEN_PREFIX = "dm_";
const IDLE_LIMIT_MS = 180 * 86400_000;
const TOUCH_EVERY_MS = 86400_000;

export function mobileToken(authorization: string | null | undefined): string | null {
  const m = /^Bearer\s+(dm_[0-9a-f]{64})$/.exec(authorization ?? "");
  return m ? m[1] : null;
}

export async function createMobileSession(userId: string): Promise<string> {
  const token = TOKEN_PREFIX + randomBytes(32).toString("hex");
  await prisma.mobileSession.create({ data: { tokenHash: hashKey(token), userId } });
  return token;
}

export async function mobileSessionUser(token: string): Promise<string | undefined> {
  const s = await prisma.mobileSession.findUnique({ where: { tokenHash: hashKey(token) } });
  if (!s) return undefined;
  const now = Date.now();
  if (now - s.lastUsedAt.getTime() > IDLE_LIMIT_MS) {
    await prisma.mobileSession.delete({ where: { id: s.id } }).catch(() => {});
    return undefined;
  }
  if (now - s.lastUsedAt.getTime() > TOUCH_EVERY_MS) {
    await prisma.mobileSession.update({ where: { id: s.id }, data: { lastUsedAt: new Date(now) } }).catch(() => {});
  }
  return s.userId;
}

export async function endMobileSession(token: string) {
  await prisma.mobileSession.deleteMany({ where: { tokenHash: hashKey(token) } });
}
