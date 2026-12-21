import { NextResponse, type NextRequest } from "next/server";

// The iPhone app runs its own bundled UI from capacitor://localhost and calls
// this API cross-origin with a bearer token (lib/mobile-auth.ts). Only those
// origins get CORS, and never with credentials, so the website's cookie
// session can't be used from another origin.
const ALLOWED = /^(capacitor:\/\/localhost|ionic:\/\/localhost|https?:\/\/localhost(:\d+)?|https?:\/\/127\.0\.0\.1(:\d+)?)$/;

export function middleware(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin || !ALLOWED.test(origin)) return NextResponse.next();
  const cors: Record<string, string> = {
    "access-control-allow-origin": origin,
    "access-control-allow-methods": "GET,POST,PUT,PATCH,DELETE,OPTIONS",
    "access-control-allow-headers": "authorization,content-type",
    "access-control-max-age": "86400",
    vary: "Origin",
  };
  if (req.method === "OPTIONS") return new NextResponse(null, { status: 204, headers: cors });
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(cors)) res.headers.set(k, v);
  return res;
}

export const config = { matcher: "/api/:path*" };
