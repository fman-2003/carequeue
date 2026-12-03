"use client";

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { motion } from "motion/react";
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen, Settings } from "lucide-react";
import { cn } from "@/lib/utils";
import { logout } from "@/lib/auth/getSession";
import type { SessionUser } from "@/lib/auth/types";
import { Button } from "@/components/ui/button";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Sheet, SheetContent, SheetTitle } from "@/components/ui/sheet";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip";
import { SPRING_SNAPPY } from "@/components/motion/springs";
import AISchedulingPanel from "@/components/layout/AISchedulingPanel";
import { SessionProvider } from "./SessionProvider";
import { NAV, ROLE_LABELS, activeItem, pageTitle, type NavGroup } from "./nav";

/*
 * The dashboard frame. Adapted from the 21st.dev "Dashboard Shell" (id 43212):
 * its collapsible rail, phone drawer, breadcrumb header and grouped nav, with
 * the demo data, search box, notifications and quota meter taken out, its own
 * kit swapped for our shadcn parts, and its colours for our tokens.
 */

const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("") || "U";

/** The dealt "arc" mark: an open C (care) with a dot (the patient in the queue). */
function Mark() {
  return (
    <span aria-hidden="true" className="grid size-8 shrink-0 place-items-center rounded-lg bg-primary text-primary-foreground">
      <svg viewBox="0 0 20 20" className="size-[18px]" fill="none">
        <path d="M14.5 6A6 6 0 1 0 14.5 14" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
        <circle cx="15" cy="10" r="1.7" fill="currentColor" />
      </svg>
    </span>
  );
}

function UserAvatar({ user, size = "size-8" }: { user: SessionUser; size?: string }) {
  return (
    <Avatar className={size}>
      {user.profilePicture && <AvatarImage src={user.profilePicture} alt="" />}
      <AvatarFallback className="bg-secondary text-xs font-medium">{initials(user.name)}</AvatarFallback>
    </Avatar>
  );
}

function Sidebar({
  mode,
  collapsed,
  user,
  nav,
  activeHref,
  onNavigate,
  onToggleCollapsed,
  onLogout,
}: {
  mode: "rail" | "drawer";
  collapsed: boolean;
  user: SessionUser;
  nav: NavGroup[];
  activeHref?: string;
  onNavigate: () => void;
  onToggleCollapsed: () => void;
  onLogout: () => void;
}) {
  return (
    <>
      <div className={cn("flex h-14 shrink-0 items-center gap-2.5 border-b border-sidebar-border", collapsed ? "justify-center px-2" : "px-4")}>
        <Mark />
        {!collapsed && (
          <span className="min-w-0">
            <span className="block truncate font-heading text-[15px] leading-tight">CareQueue</span>
            <span className="block truncate text-xs leading-tight text-muted-foreground">{ROLE_LABELS[user.role] ?? user.role}</span>
          </span>
        )}
      </div>

      <nav aria-label="Main" className={cn("flex-1 overflow-y-auto py-3", collapsed ? "px-2" : "px-3")}>
        {nav.map((group, gi) => (
          <div key={group.label ?? gi} className={cn(gi > 0 && "mt-5")}>
            {group.label &&
              (collapsed ? (
                <div aria-hidden="true" className="mx-auto mb-2 h-px w-6 bg-sidebar-border" />
              ) : (
                <p id={`nav-${mode}-${gi}`} className="mb-1.5 px-2.5 font-mono text-[11px] uppercase tracking-[0.1em] text-muted-foreground">
                  {group.label}
                </p>
              ))}
            <ul className="flex flex-col gap-0.5" aria-labelledby={group.label && !collapsed ? `nav-${mode}-${gi}` : undefined}>
              {group.items.map((item) => {
                const isActive = item.href === activeHref;
                const Icon = item.icon;
                const link = (
                  <Link
                    href={item.href}
                    onClick={onNavigate}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "relative flex h-10 items-center gap-2.5 rounded-lg text-sm transition-colors",
                      collapsed ? "justify-center" : "px-2.5",
                      isActive ? "font-medium text-foreground" : "text-muted-foreground hover:bg-sidebar-accent hover:text-foreground",
                    )}
                  >
                    {/* The active pill slides from item to item (motion's layoutId). */}
                    {isActive && (
                      <motion.span
                        layoutId={`nav-pill-${mode}`}
                        transition={SPRING_SNAPPY}
                        aria-hidden="true"
                        className="absolute inset-0 rounded-lg bg-card shadow-card ring-1 ring-border"
                      />
                    )}
                    <Icon aria-hidden="true" className={cn("relative size-[18px] shrink-0", isActive && "text-primary")} />
                    {collapsed ? <span className="sr-only">{item.label}</span> : <span className="relative truncate">{item.label}</span>}
                  </Link>
                );
                return (
                  <li key={item.href}>
                    {collapsed ? (
                      <Tooltip>
                        <TooltipTrigger asChild>{link}</TooltipTrigger>
                        <TooltipContent side="right">{item.label}</TooltipContent>
                      </Tooltip>
                    ) : (
                      link
                    )}
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
      </nav>

      <div className={cn("shrink-0 border-t border-sidebar-border p-2.5", collapsed && "px-2")}>
        <div className={cn("flex items-center gap-1", collapsed && "flex-col")}>
          <Link
            href="/dashboard/profile"
            onClick={onNavigate}
            aria-label={collapsed ? `Profile: ${user.name}` : undefined}
            className={cn("flex min-w-0 items-center gap-2.5 rounded-lg p-1.5 transition-colors hover:bg-sidebar-accent", !collapsed && "flex-1")}
          >
            <UserAvatar user={user} size="size-7" />
            {!collapsed && (
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium leading-tight">{user.name}</span>
                <span className="block truncate text-xs leading-tight text-muted-foreground">{user.email}</span>
              </span>
            )}
          </Link>
          <Button variant="ghost" size="icon-sm" onClick={onLogout} aria-label="Log out" title="Log out">
            <LogOut />
          </Button>
          {mode === "rail" && (
            <Button
              variant="ghost"
              size="icon-sm"
              onClick={onToggleCollapsed}
              aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
              aria-expanded={!collapsed}
            >
              {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
            </Button>
          )}
        </div>
      </div>
    </>
  );
}

export function DashboardShell({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);

  const nav = NAV[user.role] ?? [];
  const activeHref = activeItem(nav, pathname)?.href;
  const title = pageTitle(nav, pathname);

  const handleLogout = async () => {
    await logout(); // the cookie is httpOnly, so only the server can clear it
    router.replace("/login");
    router.refresh();
  };

  const sidebar = (mode: "rail" | "drawer") => (
    <Sidebar
      mode={mode}
      collapsed={mode === "rail" && collapsed}
      user={user}
      nav={nav}
      activeHref={activeHref}
      onNavigate={() => setDrawerOpen(false)}
      onToggleCollapsed={() => setCollapsed((v) => !v)}
      onLogout={handleLogout}
    />
  );

  return (
    <SessionProvider user={user}>
      <div className="flex h-dvh overflow-hidden bg-background">
        <a
          href="#main"
          className="sr-only z-50 rounded-md bg-card px-3 py-2 text-sm focus:not-sr-only focus:fixed focus:left-3 focus:top-3"
        >
          Skip to content
        </a>

        <aside
          aria-label="Primary"
          className={cn(
            "hidden shrink-0 flex-col border-r border-sidebar-border bg-sidebar transition-[width] duration-200 ease-out motion-reduce:transition-none md:flex",
            collapsed ? "w-16" : "w-60",
          )}
        >
          {sidebar("rail")}
        </aside>

        <div className="flex min-w-0 flex-1 flex-col">
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-border px-3 md:px-6">
            <Button
              variant="ghost"
              size="icon"
              className="md:hidden"
              aria-label="Open navigation"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
            >
              <Menu />
            </Button>
            <nav aria-label="Breadcrumb" className="min-w-0">
              <ol className="flex min-w-0 items-center gap-1.5 text-sm">
                <li className="hidden text-muted-foreground sm:block">CareQueue</li>
                <li aria-hidden="true" className="hidden text-muted-foreground/60 sm:block">
                  /
                </li>
                <li aria-current="page" className="truncate font-medium">
                  {title}
                </li>
              </ol>
            </nav>
            <div className="ml-auto flex items-center gap-1">
              {user.role === "patient" && <AISchedulingPanel />}
              <Button variant="ghost" size="icon" asChild>
                <Link href="/dashboard/settings" aria-label="Settings">
                  <Settings />
                </Link>
              </Button>
              <Link href="/dashboard/profile" aria-label="Your profile" className="rounded-full p-1 transition-colors hover:bg-muted">
                <UserAvatar user={user} />
              </Link>
            </div>
          </header>

          <main id="main" className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
            <div className="mx-auto w-full max-w-7xl px-4 pb-16 pt-6 md:px-8 md:pt-8">
              <h1 className="mb-6 text-2xl leading-tight md:text-3xl">{title}</h1>
              {children}
            </div>
          </main>
        </div>

        <Sheet open={drawerOpen} onOpenChange={setDrawerOpen}>
          <SheetContent side="left" className="gap-0 bg-sidebar p-0 data-[side=left]:w-72 md:hidden">
            <SheetTitle className="sr-only">Navigation</SheetTitle>
            {sidebar("drawer")}
          </SheetContent>
        </Sheet>

      </div>
    </SessionProvider>
  );
}
