import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

// The iPhone app pings this while offline to notice the connection is back.
export function GET() {
  return NextResponse.json({ ok: true }, { headers: { "cache-control": "no-store" } });
}
