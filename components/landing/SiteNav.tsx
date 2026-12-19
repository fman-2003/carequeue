"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { ArrowUpRight, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Mark } from "@/components/layout/Mark";
import { useHideOnScroll } from "@/components/motion/useHideOnScroll";
import { WRAP } from "@/components/landing/parts";
import { RoleCta } from "@/components/landing/RoleCta";
import { NAV_LINKS } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/** "/product" is a page of its own; the rest are places on the home page. */
const isPage = (href: string) => !href.includes("#");

export function Logo() {
  return (
    <Link href="/" className="flex items-center gap-2.5 rounded-lg" aria-label="CareQueue home">
      <Mark className="size-9" />
      <span className="font-heading text-xl tracking-[-0.03em]">CareQueue</span>
    </Link>
  );
}

/**
 * The public top bar. It slides away while reading down and comes back on
 * the first scroll up. `signedIn` swaps "Sign in" for "Dashboard".
 */
export function SiteNav({ signedIn }: { signedIn: boolean }) {
  const hidden = useHideOnScroll(120);
  const pathname = usePathname();
  const router = useRouter();
  const account = signedIn ? { label: "Dashboard", href: "/dashboard" } : { label: "Sign in", href: "/login" };

  // A place on a page ("/#why") picked in the phone menu is visited only
  // once the menu has closed. While the menu is open the page is
  // scroll-locked, and a jump made then can be lost on phones.
  const [menuOpen, setMenuOpen] = useState(false);
  const pendingPlace = useRef<string | null>(null);

  function pickPlace(e: React.MouseEvent, href: string) {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return; // new tab or window: let the browser do it
    e.preventDefault(); // also stops SheetClose, so close it here
    pendingPlace.current = href;
    setMenuOpen(false);
  }

  // Runs after the menu's closing animation, as it gives focus back.
  function visitPendingPlace(e: Event) {
    const href = pendingPlace.current;
    if (!href) return;
    pendingPlace.current = null;
    e.preventDefault(); // focus stays with the page, not the menu button
    // Next tick: the scroll lock is gone by then.
    setTimeout(() => router.push(href));
  }

  return (
    <motion.header
      animate={{ y: hidden ? "-100%" : 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      className="sticky top-0 z-50 bg-background/85 backdrop-blur-md"
    >
      <nav aria-label="Main" className={cn(WRAP, "flex h-18 items-center justify-between gap-6")}>
        <Logo />

        <ul className="hidden items-center gap-7 text-[15px] whitespace-nowrap xl:flex">
          {NAV_LINKS.map((link) => (
            <li key={link.href}>
              <Link
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                className="inline-flex items-center gap-1 underline-offset-[6px] decoration-1 hover:underline aria-[current=page]:text-primary"
              >
                {link.label}
                {isPage(link.href) && <ArrowUpRight aria-hidden="true" className="size-3.5 text-primary" />}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2 sm:gap-4">
          <Link href={account.href} className="hidden text-[15px] whitespace-nowrap underline-offset-[6px] hover:underline sm:inline">
            {account.label}
          </Link>
          <RoleCta tone="solid" className="hidden h-11 sm:inline-flex" />

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" className="xl:hidden" aria-label="Open menu">
                <Menu className="size-5" />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" className="gap-0 p-6" onCloseAutoFocus={visitPendingPlace}>
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <ul className="mt-10 flex flex-col">
                {[...NAV_LINKS, account].map((link) => (
                  <li key={link.href} className="border-b border-border">
                    <SheetClose asChild>
                      <Link
                        href={link.href}
                        onClick={isPage(link.href) ? undefined : (e) => pickPlace(e, link.href)}
                        className="flex items-center justify-between py-4 font-heading text-xl tracking-[-0.02em]"
                      >
                        {link.label}
                        <ArrowUpRight aria-hidden="true" className="size-4 text-primary" />
                      </Link>
                    </SheetClose>
                  </li>
                ))}
              </ul>
              <SheetClose asChild>
                <RoleCta tone="solid" className="mt-8 justify-between" />
              </SheetClose>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </motion.header>
  );
}
