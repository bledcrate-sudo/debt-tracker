import { NextResponse } from "next/server";
import { currentUserId } from "@/lib/session";
import { loadDashboard } from "@/lib/dashboard-data";

export const dynamic = "force-dynamic";

// The iPhone app's start-up data: the same props the website's dashboard
// page renders with.
export async function GET() {
  const userId = await currentUserId();
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const data = await loadDashboard(userId);
  if (!data) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  return NextResponse.json(data, { headers: { "cache-control": "no-store" } });
}
