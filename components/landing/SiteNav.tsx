"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { AnimatePresence, motion } from "motion/react";
import { ArrowUpRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from "@/components/ui/sheet";
import { Mark } from "@/components/layout/Mark";
import { useHideOnScroll, useScrolledPast } from "@/components/motion/useHideOnScroll";
import { SPRING, SPRING_SNAPPY } from "@/components/motion/springs";
import { RoleCta } from "@/components/landing/RoleCta";
import { NAV_LINKS } from "@/components/landing/content";
import { cn } from "@/lib/utils";

/** "/product" is a page of its own; the rest are places on the home page. */
const isPage = (href: string) => !href.includes("#");

/** Its place in the load-in order (the `arrive` utility in globals.css). */
const order = (i: number) => ({ "--i": i }) as React.CSSProperties;

/** On hover the tile grows a touch and the C turns once around. */
export function Logo({ style }: { style?: React.CSSProperties }) {
  return (
    <Link href="/" style={style} className="group arrive flex items-center gap-2.5 rounded-lg" aria-label="CareQueue home">
      <Mark className="size-9 transition-[scale] duration-300 *:transition-transform *:duration-700 *:ease-[cubic-bezier(0.16,1,0.3,1)] motion-safe:group-hover:scale-105 motion-safe:group-hover:*:rotate-[360deg]" />
      <span className="font-heading text-xl tracking-[-0.03em]">CareQueue</span>
    </Link>
  );
}

/**
 * The hamburger: two lines that turn into an X when `open`. Motion animates
 * from `initial` to `animate`, so the copy inside the menu starts as two
 * lines and turns into the X as the menu slides in.
 */
function MenuLines({ open }: { open: boolean }) {
  const line = "absolute left-0 h-0.5 w-5 rounded-full bg-current";
  const turn = { ...SPRING, delay: 0.12 };
  return (
    <span aria-hidden="true" className="relative block h-3 w-5">
      <motion.span className={cn(line, "top-0")} initial={{ y: 0, rotate: 0 }} animate={open ? { y: 5, rotate: 45 } : {}} transition={turn} />
      <motion.span className={cn(line, "bottom-0")} initial={{ y: 0, rotate: 0 }} animate={open ? { y: -5, rotate: -45 } : {}} transition={turn} />
    </span>
  );
}

/**
 * The public top bar.
 *  - At the top of the page it is a plain full-width bar. Once the page
 *    scrolls, it pulls in to a floating glass pill.
 *  - It slides away while reading down and comes back on the first scroll up.
 *  - A soft pill follows the pointer (or keyboard focus) from link to link.
 *  - Its parts arrive one after another on first load.
 * `signedIn` swaps "Sign in" for "Dashboard".
 */
export function SiteNav({ signedIn }: { signedIn: boolean }) {
  const hidden = useHideOnScroll(120);
  const floating = useScrolledPast(40);
  const pathname = usePathname();
  const router = useRouter();
  const account = signedIn ? { label: "Dashboard", href: "/dashboard" } : { label: "Sign in", href: "/login" };
  const [hovered, setHovered] = useState<string | null>(null);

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

  const menuItems = [...NAV_LINKS, account];

  return (
    <motion.header
      // -120%, not -100%, so the pill's shadow leaves the screen with it.
      animate={{ y: hidden ? "-120%" : 0 }}
      transition={{ duration: 0.25, ease: [0.16, 1, 0.3, 1] }}
      // The header's height stays 72px in both shapes (h-18, or pt-2 + h-16),
      // so the page under it never jumps.
      // At the top the ground sits on the header, full width, so nothing
      // shows beside the bar on wide screens.
      className={cn(
        "sticky top-0 z-50 px-2 transition-[padding,background-color] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none sm:px-4",
        floating ? "pt-2" : "bg-background",
      )}
    >
      <nav
        aria-label="Main"
        className={cn(
          "mx-auto flex w-full items-center justify-between gap-6 border",
          "transition-[max-width,height,padding,border-radius,background-color,border-color,box-shadow] duration-500 ease-[cubic-bezier(0.16,1,0.3,1)] motion-reduce:transition-none",
          floating
            ? "h-16 max-w-[1180px] rounded-[2rem] border-border bg-background/75 pr-2 pl-4 shadow-[0_8px_30px_-12px_rgb(0_0_0/0.25)] backdrop-blur-md sm:pl-5"
            : "h-18 max-w-[1320px] rounded-none border-transparent px-3 sm:px-4 lg:px-8",
        )}
      >
        <Logo style={order(0)} />

        <ul className="hidden items-center gap-1 text-[15px] whitespace-nowrap xl:flex" onPointerLeave={() => setHovered(null)}>
          {NAV_LINKS.map((link, i) => (
            <li key={link.href} style={order(i + 1)} className="arrive relative">
              <AnimatePresence>
                {hovered === link.href && (
                  <motion.span
                    layoutId="nav-hover"
                    aria-hidden="true"
                    className="absolute inset-0 rounded-full bg-foreground/[0.07]"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={SPRING_SNAPPY}
                  />
                )}
              </AnimatePresence>
              <Link
                href={link.href}
                aria-current={pathname === link.href ? "page" : undefined}
                onPointerEnter={() => setHovered(link.href)}
                onFocus={() => setHovered(link.href)}
                onBlur={() => setHovered(null)}
                className="relative inline-flex items-center gap-1 rounded-full px-3.5 py-2 aria-[current=page]:text-primary"
              >
                {link.label}
                {isPage(link.href) && <ArrowUpRight aria-hidden="true" className="size-3.5 text-primary" />}
              </Link>
            </li>
          ))}
        </ul>

        <div className="flex items-center gap-2 sm:gap-4">
          <Link
            href={account.href}
            style={order(NAV_LINKS.length + 1)}
            className="arrive hidden text-[15px] whitespace-nowrap underline-offset-[6px] hover:underline sm:inline"
          >
            {account.label}
          </Link>
          <RoleCta tone="solid" style={order(NAV_LINKS.length + 2)} className="arrive shine hidden h-11 sm:inline-flex" />

          <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
            <SheetTrigger asChild>
              <Button variant="ghost" size="icon" style={order(1)} className="arrive xl:hidden" aria-label="Open menu">
                <MenuLines open={false} />
              </Button>
            </SheetTrigger>
            <SheetContent side="right" showCloseButton={false} className="gap-0 p-6" onCloseAutoFocus={visitPendingPlace}>
              <SheetTitle className="sr-only">Menu</SheetTitle>
              <SheetClose asChild>
                <Button variant="ghost" size="icon" className="absolute top-3 right-3" aria-label="Close menu">
                  <MenuLines open />
                </Button>
              </SheetClose>
              <ul className="mt-10 flex flex-col">
                {menuItems.map((link, i) => (
                  <motion.li
                    key={link.href}
                    className="border-b border-border"
                    initial={{ opacity: 0, x: 24 }}
                    animate={{ opacity: 1, x: 0 }}
                    transition={{ ...SPRING, delay: 0.08 + i * 0.05 }}
                  >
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
                  </motion.li>
                ))}
              </ul>
              <motion.div
                initial={{ opacity: 0, y: 12 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ ...SPRING, delay: 0.08 + menuItems.length * 0.05 }}
              >
                <SheetClose asChild>
                  <RoleCta tone="solid" className="mt-8 w-full justify-between" />
                </SheetClose>
              </motion.div>
            </SheetContent>
          </Sheet>
        </div>
      </nav>
    </motion.header>
  );
}
