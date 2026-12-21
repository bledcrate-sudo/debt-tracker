import { NextResponse } from "next/server";
import { z } from "zod";
import bcrypt from "bcryptjs";
import { prisma } from "@/lib/prisma";
import { normalizeEmail } from "@/lib/email";
import { rateLimit } from "@/lib/rate-limit";
import { createMobileSession, endMobileSession, mobileToken } from "@/lib/mobile-auth";

const schema = z.object({ email: z.string().min(1), password: z.string().min(1) });

// Sign-in for the iPhone app: email + password in, bearer token out.
export async function POST(req: Request) {
  const parsed = schema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter your email and password" }, { status: 400 });
  const email = normalizeEmail(parsed.data.email);
  if (!rateLimit(`login:${email}`, 10, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }
  const user = await prisma.user.findUnique({ where: { email } });
  const ok = user ? await bcrypt.compare(parsed.data.password, user.password) : false;
  if (!user || !ok) return NextResponse.json({ error: "Invalid email or password" }, { status: 401 });
  const token = await createMobileSession(user.id);
  return NextResponse.json({ token });
}

// Sign out: forget this token.
export async function DELETE(req: Request) {
  const token = mobileToken(req.headers.get("authorization"));
  if (token) await endMobileSession(token);
  return NextResponse.json({ ok: true });
}
