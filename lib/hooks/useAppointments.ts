"use client";

import useSWR from "swr";
import { useSearchParams } from "next/navigation";
import { api, fetcher } from "@/lib/hooks/fetcher";
import type { AppointmentStatus } from "@/lib/constants";

type Person = { _id: string | null; name: string; email?: string; phone?: string; transferred?: boolean } | null;

export type AppointmentRow = {
  _id: string;
  patientId: Person;
  doctorId: Person;
  clinicId: { _id: string; name: string } | null;
  date: string;
  timeSlot: string;
  startsAt: string;
  status: AppointmentStatus;
  reason?: string;
  noShowRisk?: number;
  hasVisitRecord?: boolean;
  createdAt: string;
};

export type AppointmentPage = {
  items: AppointmentRow[];
  page: number;
  limit: number;
  total: number;
  totalPages: number;
};

export type AppointmentQuery = {
  page?: number;
  limit?: number;
  status?: string;
  scope?: string;
  sort?: string;
  q?: string;
  doctorId?: string;
  from?: string;
  to?: string;
};

/** Builds "?a=1&b=2", leaving out empty values. */
export function toQueryString(query: Record<string, string | number | undefined>) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(query)) {
    if (value !== undefined && value !== "") params.set(key, String(value));
  }
  const text = params.toString();
  return text ? `?${text}` : "";
}

/**
 * One page of appointments from the server.
 *
 * SWR caches each page by its URL, so going back to a page you have seen
 * is instant. `keepPreviousData` keeps the old rows on screen while the
 * next page loads, so the table does not flash empty.
 */
export function useAppointments(query: AppointmentQuery) {
  const swr = useSWR<AppointmentPage>(`/api/appointments${toQueryString(query)}`, fetcher, {
    keepPreviousData: true,
  });

  /**
   * Changes one appointment's status. The row updates at once; if the
   * server refuses, the list is reloaded and the error is thrown on.
   */
  async function changeStatus(id: string, status: AppointmentStatus) {
    await swr.mutate(
      async () => {
        await api(`/api/appointments/${id}`, { method: "PATCH", body: JSON.stringify({ status }) });
        return undefined;
      },
      {
        // Keep the optimistic row until the refetch below brings real data.
        populateCache: false,
        // Rows only exist once a page has loaded, so `current` is set here.
        optimisticData: (current) => ({
          ...current!,
          items: current!.items.map((a) => (a._id === id ? { ...a, status } : a)),
        }),
        rollbackOnError: true,
        revalidate: true,
      },
    );
  }

  return { ...swr, changeStatus };
}

const LIST_KEYS = ["status", "scope", "sort", "q", "doctorId", "from", "to"] as const;
type ListKey = (typeof LIST_KEYS)[number];

/**
 * List filters kept in the URL (?page=3&status=pending), so a refresh or
 * the Back button keeps your place, and a link can be shared.
 *
 * Uses the browser's own history API, which Next.js syncs with
 * useSearchParams, so changing a filter does not ask the server for the
 * page again. Page clicks add a history entry; filters and typing replace
 * the current one.
 */
export function useListParams() {
  const params = useSearchParams();

  const query: AppointmentQuery = { page: Math.max(1, Number(params.get("page")) || 1) };
  for (const key of LIST_KEYS) {
    const value = params.get(key);
    if (value) query[key] = value;
  }

  function update(changes: Partial<Record<ListKey, string>> & { page?: number }) {
    const next = new URLSearchParams(params.toString());
    for (const [key, value] of Object.entries(changes)) {
      if (value === undefined || value === "" || (key === "page" && value === 1)) next.delete(key);
      else next.set(key, String(value));
    }
    // A new filter or search starts again at page 1.
    if (!("page" in changes)) next.delete("page");
    if (next.toString() === params.toString()) return;

    const url = next.size ? `?${next}` : window.location.pathname;
    if ("page" in changes) window.history.pushState(null, "", url);
    else window.history.replaceState(null, "", url);
  }

  return { query, update };
}
