import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/currentUser";
import { FOOTER } from "@/components/landing/content";

/**
 * The frame for login and signup: a soft colour wash at the top, one
 * narrow centred column, and a help line at the bottom.
 *
 * A signed-in visitor goes to the dashboard instead. This uses the same
 * check as the dashboard layout (session cookie plus a live user), so the
 * two layouts can never send a visitor back and forth.
 */
export default async function AuthLayout({ children }: { children: React.ReactNode }) {
  if (await getCurrentUser()) redirect("/dashboard");

  return (
    <div className="relative flex min-h-svh flex-col overflow-x-clip bg-background">
      <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 h-[26rem] bg-wash" />
      <main id="main" className="relative flex flex-1 flex-col items-center px-5 pt-[clamp(2.5rem,11vh,7rem)] pb-12">
        <div className="w-full max-w-[400px]">{children}</div>
      </main>
      <footer className="relative pb-6 text-center text-[13px] text-muted-foreground">
        Need help?{" "}
        <a href={`mailto:${FOOTER.email}`} className="text-foreground underline-offset-4 hover:underline">
          {FOOTER.email}
        </a>
      </footer>
    </div>
  );
}
