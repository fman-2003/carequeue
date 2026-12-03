"use client";

import { useEffect, useRef, useState } from "react";
import useSWR from "swr";
import { CirclePlus, Hourglass } from "lucide-react";
import { toast } from "sonner";
import PageTour from "@/components/ui/PageTour";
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
 * earlier free time with the same doctor. When one opens, WhatsApp sends an
 * offer that stays open for a short time (the countdown here). The list
 * refreshes every 30 seconds to pick up offers.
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
        description="Wait for an earlier time with your doctor. When one opens, WhatsApp sends you an offer to accept or decline."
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
                  <Countdown expiresAt={e.expiresAt} waitlistId={e._id} onExpired={() => mutate()} />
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

/** Time left on an offer. At zero it tells the server the offer lapsed, once. */
function Countdown({ expiresAt, waitlistId, onExpired }: { expiresAt: string; waitlistId: string; onExpired: () => void }) {
  const [now, setNow] = useState(() => Date.now());
  const fired = useRef(false);
  const left = new Date(expiresAt).getTime() - now;
  const expired = left <= 0;

  useEffect(() => {
    if (expired) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [expired]);

  useEffect(() => {
    if (!expired || fired.current) return;
    fired.current = true;
    api(`/api/waitlist/${waitlistId}/expire`, { method: "POST" })
      .catch(() => {})
      .finally(onExpired);
  }, [expired, waitlistId, onExpired]);

  const mins = Math.max(0, Math.floor(left / 60_000));
  const secs = Math.max(0, Math.floor((left % 60_000) / 1000));
  return (
    <Badge className={left < 10 * 60_000 ? "bg-error-light text-error-text" : "bg-warning-light text-warning-text"}>
      {expired ? (
        "Offer ended"
      ) : (
        <>
          Offer ends in{" "}
          <span className="font-mono tabular-nums">
            {mins}:{String(secs).padStart(2, "0")}
          </span>
        </>
      )}
    </Badge>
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
      toast.success("You are on the waitlist. We'll message you on WhatsApp if a time opens.");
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
