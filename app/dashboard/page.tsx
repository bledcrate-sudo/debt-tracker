import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { loadDashboard } from "@/lib/dashboard-data";
import Dashboard from "./Dashboard";

export default async function DashboardPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");
  const data = await loadDashboard(session.user.id);
  if (!data) redirect("/login");
  return <Dashboard {...data} />;
}
