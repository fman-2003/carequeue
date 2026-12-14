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
import {
  DOCTOR_STATUS_URL,
  type DoctorOption,
  type DoctorStatus,
} from "@/components/doctor/types";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { doctorTitle } from "@/lib/utils/text";
import { addDays, formatDay, lagosToday } from "@/lib/utils/time";

/*
 * Booking, in the order a person thinks about it: who, which day, what
 * time. The day strip shows how many times are still free, so closed and
 * full days are visible before anyone taps them. The summary card holds
 * the button and stays in view on wide screens.
 *
 * A patient with a doctor books only with them, inside the doctor's own
 * days and hours. A patient with no doctor starts on "Any available
 * doctor": the server picks a free doctor for the chosen time. While a
 * request for a new doctor waits, booking is paused.
 */

type Person = { _id: string; name: string };
type UsersResponse = { doctors?: DoctorOption[]; patients?: Person[] };
type CalendarResponse = { days: DaySummary[]; lastBookable: string };

const WINDOW = 14;
/** The slots route and the booking route both read this as "any free doctor". */
const ANY = "any";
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
  // A patient's doctor, and any request still waiting (changed in Settings).
  const status = useSWR<DoctorStatus>(
    isDoctor ? null : DOCTOR_STATUS_URL,
    fetcher,
  );
  const preferred = status.data?.doctor ?? null;
  const pending = status.data?.pending ?? null;

  const [doctorPick, setDoctorPick] = useState(ANY);
  const [patientId, setPatientId] = useState("");
  const [from, setFrom] = useState(() => lagosToday());
  const [date, setDate] = useState("");
  const [timeSlot, setTimeSlot] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Nothing is fetched until the patient's status is known, or while paused.
  const doctorId = isDoctor
    ? userId
    : !status.data || pending
      ? ""
      : (preferred?._id ?? doctorPick);
  const doctors = people.data?.doctors ?? [];
  const patients = people.data?.patients ?? [];
  const picked = doctors.find((d) => d._id === doctorId);
  const doctorName = isDoctor
    ? "You"
    : preferred
      ? doctorTitle(preferred.name)
      : picked
        ? doctorTitle(picked.name)
        : doctorId === ANY
          ? "Any available doctor"
          : undefined;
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
      const booked = await api<{ doctorName?: string }>("/api/appointments", {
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
      const when = `${formatDay(date)} at ${timeSlot.slice(0, 5)}`;
      // With "any", only the reply says which doctor was free.
      toast.success(
        isDoctor
          ? `Booked for ${when}`
          : `Booked with ${doctorTitle(booked.doctorName)} for ${when}`,
      );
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
        // A doctor request may have been sent from another tab.
        if (!isDoctor) status.mutate();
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
              preferred ? "Your doctor" : "Who you would like to see"
            }
          >
            {status.error || people.error ? (
              <p className="text-sm text-error-text">
                {(status.error ?? people.error)?.message}
              </p>
            ) : pending ? (
              <p
                role="status"
                className="rounded-lg bg-warning-light px-3 py-2.5 text-sm text-warning-text"
              >
                Booking is paused while {doctorTitle(pending.doctorName)}{" "}
                decides on your request.{" "}
                <Link href="/dashboard/settings" className="font-medium underline">
                  Withdraw the request in Settings
                </Link>{" "}
                to book now.
              </p>
            ) : preferred ? (
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <p className="font-medium">{doctorTitle(preferred.name)}</p>
                  {preferred.hours && (
                    <p className="text-[13px] text-muted-foreground">
                      Works {preferred.hours}
                    </p>
                  )}
                </div>
                <Link
                  href="/dashboard/settings"
                  className="text-[13px] font-medium text-primary hover:underline"
                >
                  Change in Settings
                </Link>
              </div>
            ) : people.data && doctors.length === 0 ? (
              <EmptyNote>This clinic has no doctors yet.</EmptyNote>
            ) : (
              <div className="space-y-2">
                <Select
                  value={doctorPick}
                  onValueChange={chooseDoctor}
                  disabled={!people.data || !status.data}
                >
                  <SelectTrigger aria-label="Doctor" className="w-full sm:w-96">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value={ANY}>Any available doctor</SelectItem>
                    {doctors.map((d) => (
                      <SelectItem key={d._id} value={d._id}>
                        {doctorTitle(d.name)}
                        {d.hours ? ` · ${d.hours}` : ""}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
                <p className="text-[13px] text-muted-foreground">
                  You have no preferred doctor, so you can book with any
                  doctor here.
                </p>
              </div>
            )}
          </DataCard>
        )}

        <DataCard
          title="Day"
          description="Lagos time. Days with no free time can't be picked."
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
            <EmptyNote>
              {pending
                ? "Booking is paused until your doctor request is answered."
                : "Choose a doctor first."}
            </EmptyNote>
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
