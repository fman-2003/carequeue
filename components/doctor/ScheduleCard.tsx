"use client";

import { useState } from "react";
import useSWR from "swr";
import { toast } from "sonner";
import { DataCard } from "@/components/dashboard/DataCard";
import { Field } from "@/components/forms/fields";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { api, ApiError, fetcher } from "@/lib/hooks/fetcher";
import { DAY_NAMES, scheduleProblem, sortDays, type ClinicHours, type DoctorSchedule } from "@/lib/utils/schedule";

/*
 * A doctor's own working days and hours, inside the clinic's. Patients who
 * chose this doctor can only book inside them. Choosing all the clinic's
 * days and hours saves "no own hours", so later clinic changes carry over.
 */

type ScheduleData = { schedule: DoctorSchedule | null; clinic: ClinicHours; times: string[]; problem: string | null };
const SCHEDULE_URL = "/api/doctors/schedule";

export function ScheduleCard() {
  const { data, error, mutate } = useSWR<ScheduleData>(SCHEDULE_URL, fetcher);
  return (
    <DataCard title="My days and hours" description="Patients who chose you can only book inside these. They must sit inside the clinic's own days and hours.">
      {error && !data ? (
        <p className="text-sm text-error-text" role="alert">
          {error.message}
        </p>
      ) : !data ? (
        <Skeleton className="h-32 w-full" />
      ) : data.times.length < 2 ? (
        <p className="text-sm text-muted-foreground">Your clinic has no opening hours set yet.</p>
      ) : (
        <ScheduleForm data={data} onSaved={() => mutate()} />
      )}
    </DataCard>
  );
}

function ScheduleForm({ data, onSaved }: { data: ScheduleData; onSaved: () => void }) {
  const clinicDays = sortDays(data.clinic.workingDays ?? [1, 2, 3, 4, 5]);
  const first = data.times[0];
  const last = data.times[data.times.length - 1];
  // Saved hours the clinic has since narrowed start inside the clinic's,
  // so no closed day is stuck "on" behind a disabled button.
  const onGrid = (time: string | undefined, fallback: string) => (time && data.times.includes(time) ? time : fallback);
  const [days, setDays] = useState(() => (data.schedule?.workingDays ?? clinicDays).filter((day) => clinicDays.includes(day)));
  const [start, setStart] = useState(() => onGrid(data.schedule?.startTime, first));
  const [end, setEnd] = useState(() => onGrid(data.schedule?.endTime, last));
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState("");

  const draft: DoctorSchedule = { workingDays: sortDays(days), startTime: start, endTime: end };
  const problem = scheduleProblem(data.clinic, draft);
  const clinicHours = draft.workingDays.join() === clinicDays.join() && start === first && end === last;

  function toggle(day: number) {
    setDays((current) => (current.includes(day) ? current.filter((d) => d !== day) : [...current, day]));
  }

  async function save() {
    setSaving(true);
    setNotice("");
    try {
      const { outsideBookings } = await api<{ outsideBookings: number }>(SCHEDULE_URL, {
        method: "PATCH",
        body: JSON.stringify({ schedule: clinicHours ? null : draft }),
      });
      toast.success("Your days and hours are saved.");
      if (outsideBookings) {
        setNotice(
          `${outsideBookings} upcoming visit${outsideBookings === 1 ? " falls" : "s fall"} outside these hours. ` +
            "They stay booked: move or cancel them on the Appointments page if needed.",
        );
      }
      onSaved();
    } catch (err) {
      toast.error(err instanceof ApiError ? err.message : "Could not save. Please try again.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="space-y-4">
      {data.problem && (
        <p className="text-[13px] text-error-text" role="alert">
          Your saved hours no longer fit the clinic&apos;s: {data.problem} Please save new ones.
        </p>
      )}

      <fieldset>
        <legend className="mb-2 text-sm font-medium">Days I work</legend>
        <div className="flex flex-wrap gap-2">
          {sortDays([0, 1, 2, 3, 4, 5, 6]).map((day) => {
            const clinicOpen = clinicDays.includes(day);
            const on = days.includes(day);
            return (
              <Button
                key={day}
                type="button"
                size="sm"
                variant={on && clinicOpen ? "default" : "outline"}
                aria-pressed={on && clinicOpen}
                disabled={!clinicOpen}
                title={clinicOpen ? undefined : "The clinic is closed on this day"}
                onClick={() => toggle(day)}
              >
                {DAY_NAMES[day]}
              </Button>
            );
          })}
        </div>
      </fieldset>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field id="startTime" label="From">
          <Select value={start} onValueChange={setStart}>
            <SelectTrigger id="startTime" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.times.slice(0, -1).map((time) => (
                <SelectItem key={time} value={time}>
                  {time}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>
        <Field id="endTime" label="To">
          <Select value={end} onValueChange={setEnd}>
            <SelectTrigger id="endTime" className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {data.times
                .filter((time) => time > start)
                .map((time) => (
                  <SelectItem key={time} value={time}>
                    {time}
                  </SelectItem>
                ))}
            </SelectContent>
          </Select>
        </Field>
      </div>

      {notice && (
        <p className="text-[13px] text-warning-text" role="status">
          {notice}
        </p>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className={problem ? "text-[13px] text-error-text" : "text-[13px] text-muted-foreground"}>
          {problem ?? (clinicHours ? "Same as the clinic's days and hours." : "Only these days and hours can be booked with you.")}
        </p>
        <Button onClick={save} disabled={!!problem || saving}>
          {saving ? "Saving…" : "Save"}
        </Button>
      </div>
    </div>
  );
}
