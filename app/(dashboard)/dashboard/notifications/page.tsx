"use client";

import { useEffect, useState } from "react";
import useSWR, { useSWRConfig } from "swr";
import { toast } from "sonner";
import ConfirmModal from "@/components/ConfirmModal";
import { useSession } from "@/components/layout/SessionProvider";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { DeclineReasonDialog } from "@/components/notifications/DeclineReasonDialog";
import { NotificationItem } from "@/components/notifications/NotificationItem";
import { SUMMARY_URL, type NotificationItemData, type NotificationPage } from "@/components/notifications/types";
import { Badge } from "@/components/ui/badge";
import Pagination from "@/components/ui/Pagination";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { api, ApiError } from "@/lib/hooks/fetcher";
import type { NotificationKind } from "@/lib/notifications/catalog";
import { otherParty } from "@/lib/notifications/notice";
import type { DoctorDeclineReason } from "@/lib/constants";

/*
 * Everything CareQueue sends on WhatsApp also lands here, in two tabs:
 * "Needs action" (visit requests, waitlist offers, doctor requests) and
 * "Updates". An answer from either place counts, and the other place's
 * buttons then stop working. The list checks for changes every 20 seconds
 * while something is open, so an answer given on WhatsApp shows up here.
 */

type Loaded = NotificationPage & { clockOffset: number };
type Question = { item: NotificationItemData; action: string; kind: "confirm" | "reason" };

/** The server's clock minus this device's, taken as the answer arrives (for the offer timers). */
const loadPage = (url: string) =>
  api<NotificationPage>(url).then((page): Loaded => ({ ...page, clockOffset: new Date(page.serverNow).getTime() - Date.now() }));

/** Answers that deserve a second look before they are sent. `notifies`: the other side of the visit hears about it. */
const CONFIRM_TEXT: Record<string, { title: string; message: string; confirmText: string; notifies?: boolean }> = {
  CANCEL: {
    title: "Cancel this visit?",
    message: "The time goes back to the clinic and cannot be undone.",
    confirmText: "Cancel visit",
    notifies: true,
  },
  DECLINE: {
    title: "Decline the earlier time?",
    message: "You keep your current visit and leave the waitlist for it.",
    confirmText: "Decline",
  },
};

export default function NotificationsPage() {
  const { role } = useSession();
  const [tab, setTab] = useState<NotificationKind>("action");
  const [page, setPage] = useState(1);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [question, setQuestion] = useState<Question | null>(null);
  const { mutate: mutateKey } = useSWRConfig();

  const { data, error, mutate } = useSWR<Loaded>(`/api/notifications?tab=${tab}&page=${page}`, loadPage, {
    refreshInterval: (latest) => (latest?.items.some((item) => item.open) ? 20_000 : 60_000),
    keepPreviousData: true,
  });
  const counts = data?.counts;

  // Opening Updates marks them read. The dots stay until the next refresh; the bell clears now.
  useEffect(() => {
    if (tab !== "info" || !counts?.unread) return;
    api("/api/notifications/read", { method: "PATCH" })
      .then(() => mutateKey(SUMMARY_URL))
      .catch(() => {});
  }, [tab, counts?.unread, mutateKey]);

  const refresh = () => Promise.all([mutate(), mutateKey(SUMMARY_URL)]);

  async function send(item: NotificationItemData, action: string, reason?: DoctorDeclineReason) {
    setBusyId(item._id);
    try {
      const { message } = await api<{ message: string }>(`/api/notifications/${item._id}/respond`, {
        method: "POST",
        body: JSON.stringify({ action, reason }),
      });
      toast.success(message);
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Something went wrong. Please try again.");
    } finally {
      setBusyId(null);
      setQuestion(null);
      await refresh();
    }
  }

  function answer(item: NotificationItemData, action: string) {
    if (item.type === "doctor_request" && action === "DECLINE") return setQuestion({ item, action, kind: "reason" });
    if (action === "CANCEL" || (item.type === "waitlist_offer" && action === "DECLINE")) {
      return setQuestion({ item, action, kind: "confirm" });
    }
    void send(item, action);
  }

  /** A waitlist offer ran out on screen: hand the slot on now, then show the new state. */
  function offerEnded(item: NotificationItemData) {
    if (!item.ref) return;
    api(`/api/waitlist/${item.ref.id}/expire`, { method: "POST" })
      .catch(() => {})
      .finally(() => void refresh());
  }

  function chooseTab(next: string) {
    setTab(next as NotificationKind);
    setPage(1);
  }

  const items = data?.items ?? [];
  const confirm = question?.kind === "confirm" ? CONFIRM_TEXT[question.action] : null;

  return (
    <div className="space-y-4">
      <Tabs value={tab} onValueChange={chooseTab}>
        <TabsList>
          <TabsTrigger value="action">
            Needs action
            {!!counts?.open && <Badge className="ml-1.5 h-5 min-w-5 px-1.5">{counts.open}</Badge>}
          </TabsTrigger>
          <TabsTrigger value="info">
            Updates
            {!!counts?.unread && (
              <Badge variant="secondary" className="ml-1.5 h-5 min-w-5 px-1.5">
                {counts.unread} new
              </Badge>
            )}
          </TabsTrigger>
        </TabsList>
      </Tabs>

      <DataCard
        flush
        title={tab === "action" ? "Waiting for your answer" : "Updates"}
        description="Everything we send you on WhatsApp is here too. Answer here or on WhatsApp: the first answer counts."
      >
        {error && !data ? (
          <p className="p-5 text-sm text-error-text" role="alert">
            {error.message}
          </p>
        ) : !data ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading notifications">
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
            <Skeleton className="h-16 w-full" />
          </div>
        ) : items.length === 0 ? (
          <div className="p-5">
            <EmptyNote>{tab === "action" ? "Nothing needs your answer right now." : "No updates yet."}</EmptyNote>
          </div>
        ) : (
          <ul className="divide-y divide-border" aria-label={tab === "action" ? "Needs action" : "Updates"}>
            {items.map((item) => (
              <NotificationItem
                key={item._id}
                item={item}
                clockOffset={data.clockOffset}
                busy={busyId === item._id}
                onAnswer={answer}
                onOfferEnded={offerEnded}
              />
            ))}
          </ul>
        )}
      </DataCard>

      {data && <Pagination currentPage={data.page} totalPages={data.totalPages} onPageChange={setPage} />}

      {question && confirm && (
        <ConfirmModal
          title={confirm.title}
          message={confirm.message}
          notify={confirm.notifies ? otherParty(role) : undefined}
          confirmText={confirm.confirmText}
          cancelText="Back"
          danger
          onConfirm={() => {
            // Closed at once so a second tap cannot send twice; the item shows it is busy.
            setQuestion(null);
            void send(question.item, question.action);
          }}
          onCancel={() => setQuestion(null)}
        />
      )}
      {question?.kind === "reason" && (
        <DeclineReasonDialog
          patientText="The patient will see the reason you pick, and can choose another doctor."
          busy={busyId === question.item._id}
          onConfirm={(reason) => void send(question.item, question.action, reason)}
          onCancel={() => setQuestion(null)}
        />
      )}
    </div>
  );
}
