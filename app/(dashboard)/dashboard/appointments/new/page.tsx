"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import useSWR from "swr";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { toast } from "sonner";
import { useSession } from "@/components/layout/SessionProvider";
import ClinicGuard from "@/components/ClinicGuard";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import {
  DayStrip,
  SlotGrid,
  type DaySummary,
  type SlotOption,
} from "@/components/booking/pickers";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { addDays, formatDay, lagosToday } from "@/lib/utils/time";

/*
 * Booking, in the order a person thinks about it: who, which day, what
 * time. The day strip shows how many times are still free, so closed and
 * full days are visible before anyone taps them. The summary card holds
 * the button and stays in view on wide screens.
 */

type Person = { _id: string; name: string };
type UsersResponse = { doctors?: Person[]; patients?: Person[] };
type MeResponse = { user?: { preferredDoctorId?: Person | null } };
type CalendarResponse = { days: DaySummary[]; lastBookable: string };

const WINDOW = 14;
const REASON_MAX = 500;

export default function BookPage() {
  const { role, clinicId } = useSession();
  return (
    <ClinicGuard hasClinic={!!clinicId} role={role}>
      {role === "admin" ? (
        <EmptyNote>
          Admins don&apos;t book visits. Doctors and patients do.
        </EmptyNote>
      ) : (
        <BookingForm />
      )}
    </ClinicGuard>
  );
}

function BookingForm() {
  const router = useRouter();
  const { role, id: userId, clinicId } = useSession();
  const isDoctor = role === "doctor";

  const people = useSWR<UsersResponse>("/api/users", fetcher);
  // A patient with a preferred doctor books with that doctor (changed in Settings).
  const me = useSWR<MeResponse>(isDoctor ? null : "/api/users/me", fetcher);
  const preferred = me.data?.user?.preferredDoctorId ?? null;

  const [doctorPick, setDoctorPick] = useState("");
  const [patientId, setPatientId] = useState("");
  const [from, setFrom] = useState(() => lagosToday());
  const [date, setDate] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const doctorId = isDoctor ? userId : (preferred?._id ?? doctorPick);
  const doctors = people.data?.doctors ?? [];
  const patients = people.data?.patients ?? [];
  const doctorName = isDoctor
    ? "You"
    : (preferred?.name ?? doctors.find((d) => d._id === doctorId)?.name);
  const patientName = isDoctor
    ? patients.find((p) => p._id === patientId)?.name
    : "You";

  const slotsUrl = `/api/clinics/${clinicId}/slots?doctorId=${doctorId}`;
  const calendar = useSWR<CalendarResponse>(
    doctorId ? `${slotsUrl}&from=${from}&days=${WINDOW}` : null,
    fetcher,
    {
      keepPreviousData: true,
    },
  );
  const day = useSWR<{ slots: SlotOption[] }>(
    doctorId && date ? `${slotsUrl}&date=${date}` : null,
    fetcher,
  );

  const today = lagosToday();
  const canGoBack = from > today;
  const canGoOn =
    !!calendar.data && addDays(from, WINDOW) <= calendar.data.lastBookable;
  const ready =
    !!doctorId && !!date && !!timeSlot && (!isDoctor || !!patientId);

  function chooseDoctor(id: string) {
    setDoctorPick(id);
    setDate("");
    setTimeSlot("");
  }
  function chooseDay(next: string) {
    setDate(next);
    setTimeSlot("");
  }

  async function book() {
    if (!ready) return;
    setBusy(true);
    setError("");
    try {
      await api("/api/appointments", {
        method: "POST",
        body: JSON.stringify({
          patientId: isDoctor ? patientId : userId,
          doctorId,
          clinicId,
          date,
          timeSlot,
          reason: reason.trim() || undefined,
        }),
      });
      toast.success(`Booked for ${formatDay(date)} at ${timeSlot.slice(0, 5)}`);
      router.push("/dashboard/appointments?scope=upcoming");
    } catch (err) {
      setError(
        err instanceof ApiError
          ? err.message
          : "Something went wrong. Please try again.",
      );
      // Someone else took the time (409), or it is no longer open (422): show fresh times.
      if (
        err instanceof ApiError &&
        (err.status === 409 || err.status === 422)
      ) {
        setTimeSlot("");
        day.mutate();
        calendar.mutate();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="space-y-4">
        {isDoctor ? (
          <DataCard title="Patient" description="Who the visit is for">
            {people.error ? (
              <p className="text-sm text-error-text">{people.error.message}</p>
            ) : (
              <Select
                value={patientId}
                onValueChange={setPatientId}
                disabled={!people.data}
              >
                <SelectTrigger aria-label="Patient" className="w-full sm:w-80">
                  <SelectValue
                    placeholder={
                      people.data ? "Choose a patient" : "Loading patients…"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {patients.map((p) => (
                    <SelectItem key={p._id} value={p._id}>
                      {p.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </DataCard>
        ) : (
          <DataCard
            title="Doctor"
            description={
              preferred ? "Your preferred doctor" : "Who you would like to see"
            }
          >
            {preferred ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <p className="font-medium">{preferred.name}</p>
                <Link
                  href="/dashboard/settings"
                  className="text-[13px] font-medium text-primary hover:underline"
                >
                  Change in Settings
                </Link>
              </div>
            ) : people.error || me.error ? (
              <p className="text-sm text-error-text">
                {(people.error ?? me.error)?.message}
              </p>
            ) : people.data && doctors.length === 0 ? (
              <EmptyNote>This clinic has no doctors yet.</EmptyNote>
            ) : (
              <Select
                value={doctorPick}
                onValueChange={chooseDoctor}
                disabled={!people.data || !me.data}
              >
                <SelectTrigger aria-label="Doctor" className="w-full sm:w-80">
                  <SelectValue
                    placeholder={
                      people.data ? "Choose a doctor" : "Loading doctors…"
                    }
                  />
                </SelectTrigger>
                <SelectContent>
                  {doctors.map((d) => (
                    <SelectItem key={d._id} value={d._id}>
                      {d.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </DataCard>
        )}

        <DataCard
          title="Day"
          description="Lagos time. Closed and full days can't be picked."
          action={
            doctorId && (
              <div className="flex items-center gap-1">
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Earlier days"
                  disabled={!canGoBack}
                  onClick={() => setFrom(addDays(from, -WINDOW))}
                >
                  <ChevronLeft />
                </Button>
                <Button
                  variant="outline"
                  size="icon-sm"
                  aria-label="Later days"
                  disabled={!canGoOn}
                  onClick={() => setFrom(addDays(from, WINDOW))}
                >
                  <ChevronRight />
                </Button>
              </div>
            )
          }
        >
          {!doctorId ? (
            <EmptyNote>Choose a doctor first.</EmptyNote>
          ) : calendar.error ? (
            <p className="text-sm text-error-text">{calendar.error.message}</p>
          ) : (
            <div
              className={
                calendar.isValidating && calendar.data
                  ? "opacity-60 transition-opacity"
                  : "transition-opacity"
              }
            >
              <DayStrip
                days={calendar.data?.days}
                value={date}
                onChange={chooseDay}
              />
            </div>
          )}
        </DataCard>

        <DataCard title="Time" description={date ? formatDay(date) : undefined}>
          {!date ? (
            <EmptyNote>Choose a day to see its times.</EmptyNote>
          ) : day.error ? (
            <p className="text-sm text-error-text">{day.error.message}</p>
          ) : day.data && !day.data.slots.some((s) => s.available) ? (
            <EmptyNote>
              No free times left on this day. Try another day.
            </EmptyNote>
          ) : (
            <SlotGrid
              slots={day.data?.slots}
              value={timeSlot}
              onChange={setTimeSlot}
            />
          )}
        </DataCard>
      </div>

      <DataCard title="Your booking" className="h-auto lg:sticky lg:top-4">
        <dl className="grid grid-cols-[5.5rem_1fr] gap-x-3 gap-y-2 text-sm">
          <dt className="text-muted-foreground">Doctor</dt>
          <dd className="font-medium">{doctorName ?? "–"}</dd>
          <dt className="text-muted-foreground">Patient</dt>
          <dd className="font-medium">{patientName ?? "–"}</dd>
          <dt className="text-muted-foreground">Day</dt>
          <dd className="font-medium">{date ? formatDay(date) : "–"}</dd>
          <dt className="text-muted-foreground">Time</dt>
          <dd className="font-mono font-medium tabular-nums">
            {timeSlot ? timeSlot.slice(0, 5) : "–"}
          </dd>
        </dl>

        <div className="mt-5 space-y-1.5">
          <Label htmlFor="reason">
            Reason{" "}
            <span className="font-normal text-muted-foreground">
              (optional)
            </span>
          </Label>
          <Textarea
            id="reason"
            rows={3}
            maxLength={REASON_MAX}
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder={
              role === "doctor"
                ? "A few words can help you prepare"
                : "A few words help the doctor prepare"
            }
          />
          <p className="text-right text-xs text-muted-foreground tabular-nums">
            {reason.length}/{REASON_MAX}
          </p>
        </div>

        {error && (
          <p
            role="alert"
            className="mt-3 rounded-md bg-error-light px-3 py-2 text-sm text-error-text"
          >
            {error}
          </p>
        )}

        <Button
          className="mt-4 w-full"
          disabled={!ready || busy}
          onClick={book}
        >
          {busy ? "Booking…" : "Book this visit"}
        </Button>
        <p className="mt-3 text-xs text-muted-foreground">
          {isDoctor
            ? "The patient can cancel any time before the visit starts."
            : "You can cancel any time before the visit starts."}
        </p>
      </DataCard>
    </div>
  );
}
