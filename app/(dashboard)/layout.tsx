import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { DashboardShell } from "@/components/layout/DashboardShell";

/**
 * A server component: the session cookie is read and checked here, before
 * any HTML is sent, so a signed-out visitor goes straight to /login with no
 * loading flash. The user then reaches client pages through useSession().
 *
 * A layout is not re-run on every client navigation, so this is not the
 * security check: every API route verifies the cookie on each request.
 */
export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");

  return <DashboardShell user={user}>{children}</DashboardShell>;
}
