"use client";

import useSWR from "swr";
import { fetcher } from "@/lib/hooks/fetcher";
import type { Analytics, AnalyticsRange } from "@/lib/services/analytics.service";

/**
 * Dashboard figures from /api/analytics, worked out on the server.
 * `T` narrows the result to the caller's role (AdminAnalytics, ...).
 */
export function useAnalytics<T extends Analytics>(range: AnalyticsRange = "30d") {
  return useSWR<T>(`/api/analytics?range=${range}`, fetcher, { keepPreviousData: true });
}
