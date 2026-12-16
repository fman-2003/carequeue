"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { CirclePlus, Hourglass } from "lucide-react";
import { toast } from "sonner";
import PageTour from "@/components/ui/PageTour";
import { Countdown } from "@/components/notifications/Countdown";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { TimelineList } from "@/components/dashboard/Timeline";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { TOURS } from "@/lib/tour";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { formatDay } from "@/lib/utils/time";

/*
 * The patient's waitlist. Joining puts a confirmed booking in line for an
 * earlier free time with the same doctor. When one opens, an offer arrives
 * in Notifications and on WhatsApp, open for 45 minutes (the countdown
 * here). The list refreshes every 30 seconds to pick up offers.
 */

type Entry = {
  _id: string;
  status: "waiting" | "notified";
  place: number | null;
  date: string;
  timeSlot?: string;
  expiresAt?: string;
  doctorId: { _id: string; name: string } | null;
  appointmentId: { _id: string } | string | null;
};
type Appointment = { _id: string; date: string; timeSlot: string; doctorId?: { name: string } | null };

const WAITLIST_URL = "/api/waitlist";

export default function WaitlistPage() {
  const { data, error, mutate } = useSWR<{ waitlist: Entry[] }>(WAITLIST_URL, fetcher, { refreshInterval: 30_000 });
  const [joinOpen, setJoinOpen] = useState(false);
  const entries = data?.waitlist ?? [];

  return (
    <div className="space-y-4">
      <PageTour tourId="patient-waitlist" steps={TOURS.patient.waitlist} />

      <DataCard
        title="Your waitlist"
        description="Wait for an earlier time with your doctor. When one opens, we send you an offer in Notifications and on WhatsApp. Answer it in either place."
        action={
          <Button size="sm" onClick={() => setJoinOpen(true)}>
            <CirclePlus /> Join the waitlist
          </Button>
        }
      >
        {error && !data ? (
          <p className="text-sm text-error-text" role="alert">
            {error.message}
          </p>
        ) : !data ? (
          <div className="space-y-3" aria-busy="true" aria-label="Loading waitlist">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        ) : entries.length === 0 ? (
          <EmptyNote>You are not waiting for an earlier time.</EmptyNote>
        ) : (
          <TimelineList
            items={entries.map((e) => ({
              id: e._id,
              when: e.place ? `#${e.place}` : "Offer",
              title: e.doctorId?.name ?? "Your doctor",
              detail: `Your visit: ${formatDay(e.date)}${e.timeSlot ? ` · ${e.timeSlot.slice(0, 5)}` : ""}`,
              aside:
                e.status === "notified" && e.expiresAt ? (
                  <span className="flex flex-wrap items-center justify-end gap-2">
                    <Countdown
                      expiresAt={e.expiresAt}
                      onEnd={() =>
                        // The offer lapsed: hand the slot to the next patient now.
                        void api(`/api/waitlist/${e._id}/expire`, { method: "POST" })
                          .catch(() => {})
                          .finally(() => mutate())
                      }
                    />
                    <Button size="xs" asChild>
                      <Link href="/dashboard/notifications">Respond</Link>
                    </Button>
                  </span>
                ) : (
                  <Badge variant="secondary">
                    <Hourglass /> Waiting
                  </Badge>
                ),
            }))}
          />
        )}
      </DataCard>

      <JoinDialog
        open={joinOpen}
        onOpenChange={setJoinOpen}
        waitingFor={new Set(entries.map((e) => String(typeof e.appointmentId === "string" ? e.appointmentId : e.appointmentId?._id)))}
        onJoined={() => mutate()}
      />
    </div>
  );
}

/** Pick one confirmed, upcoming booking to put in line. */
function JoinDialog({
  open,
  onOpenChange,
  waitingFor,
  onJoined,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  waitingFor: Set<string>;
  onJoined: () => void;
}) {
  // Fetched only while the dialog is open: upcoming confirmed bookings.
  const { data, error } = useSWR<{ items: Appointment[] }>(
    open ? "/api/appointments?scope=upcoming&status=confirmed&limit=50&sort=oldest" : null,
    fetcher,
  );
  const [choice, setChoice] = useState("");
  const [busy, setBusy] = useState(false);
  const eligible = (data?.items ?? []).filter((a) => !waitingFor.has(a._id));

  async function join() {
    setBusy(true);
    try {
      await api(WAITLIST_URL, { method: "POST", body: JSON.stringify({ appointmentId: choice }) });
      toast.success("You are on the waitlist. If a time opens, we will tell you in Notifications and on WhatsApp.");
      setChoice("");
      onOpenChange(false);
      onJoined();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not join the waitlist. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Join the waitlist</DialogTitle>
          <DialogDescription>Choose the booking you would like to move earlier.</DialogDescription>
        </DialogHeader>

        {error ? (
          <p className="text-sm text-error-text">{error.message}</p>
        ) : !data ? (
          <div className="space-y-2" aria-busy="true" aria-label="Loading bookings">
            <Skeleton className="h-14 w-full" />
            <Skeleton className="h-14 w-full" />
          </div>
        ) : eligible.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            You have no confirmed upcoming booking to wait with. A booking can join once the clinic confirms it.
          </p>
        ) : (
          <RadioGroup value={choice} onValueChange={setChoice} className="max-h-72 gap-2 overflow-y-auto">
            {eligible.map((a) => (
              <Label
                key={a._id}
                htmlFor={`wl-${a._id}`}
                className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3 font-normal has-[[data-state=checked]]:border-primary has-[[data-state=checked]]:bg-accent"
              >
                <RadioGroupItem id={`wl-${a._id}`} value={a._id} />
                <span>
                  <span className="block font-medium">{a.doctorId?.name ?? "Your doctor"}</span>
                  <span className="text-[13px] text-muted-foreground">
                    {formatDay(a.date)} · {a.timeSlot.slice(0, 5)}
                  </span>
                </span>
              </Label>
            ))}
          </RadioGroup>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button onClick={join} disabled={!choice || busy}>
            {busy ? "Joining…" : "Join the waitlist"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
