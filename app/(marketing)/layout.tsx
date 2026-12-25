import { SiteNav } from "@/components/landing/SiteNav";
import { SiteFooter } from "@/components/landing/SiteFooter";
import { ScrollProgress } from "@/components/landing/scroll";
import { hasSession } from "@/lib/auth/currentUser";

/**
 * The public pages (home and product). A route group: the "(marketing)"
 * folder name is not part of the URL, it only gives these pages their own
 * layout, apart from the dashboard's.
 */
export default async function MarketingLayout({ children }: { children: React.ReactNode }) {
  const signedIn = await hasSession();
  return (
    <>
      <a
        href="#main"
        className="sr-only z-[60] rounded-md bg-primary px-4 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:top-3 focus:left-3"
      >
        Skip to content
      </a>
      <ScrollProgress />
      <SiteNav signedIn={signedIn} />
      <main id="main">{children}</main>
      <SiteFooter />
      {/* The soft blur along the bottom edge of the screen: content comes into focus as it rises. */}
      <div
        aria-hidden="true"
        className="pointer-events-none fixed inset-x-0 bottom-0 z-40 h-12 backdrop-blur-[3px] [mask-image:linear-gradient(to_top,black,transparent)]"
      />
    </>
  );
}
