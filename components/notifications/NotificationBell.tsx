"use client";

import Link from "next/link";
import useSWR from "swr";
import { Bell } from "lucide-react";
import { Button } from "@/components/ui/button";
import { fetcher } from "@/lib/hooks/fetcher";
import { SUMMARY_URL, type NotificationCounts } from "./types";

/**
 * The header bell. The number is answers still needed plus unread
 * updates. It checks once a minute while the tab is visible (SWR skips
 * hidden tabs) and again when the person comes back to the tab.
 */
export function NotificationBell() {
  const { data } = useSWR<NotificationCounts>(SUMMARY_URL, fetcher, { refreshInterval: 60_000 });
  const count = (data?.open ?? 0) + (data?.unread ?? 0);

  return (
    <Button variant="ghost" size="icon" asChild className="relative">
      <Link href="/dashboard/notifications" aria-label={count ? `Notifications, ${count} new` : "Notifications"}>
        <Bell />
        {count > 0 && (
          <span
            aria-hidden="true"
            className="absolute right-1 top-1 grid h-4 min-w-4 place-items-center rounded-full bg-primary px-1 text-[10px] font-medium leading-none text-primary-foreground"
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </Link>
    </Button>
  );
}
