"use client";

import { Suspense, useState } from "react";
import Link from "next/link";
import { CirclePlus } from "lucide-react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useSession } from "@/components/layout/SessionProvider";
import ClinicGuard from "@/components/ClinicGuard";
import ConfirmModal from "@/components/ConfirmModal";
import Pagination from "@/components/ui/Pagination";
import SearchInput from "@/components/ui/SearchInput";
import PageTour from "@/components/ui/PageTour";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";
import { StatusBadge, statusLabel } from "@/components/dashboard/StatusBadge";
import { formatNumber, formatPercent } from "@/components/dashboard/format";
import { TOURS } from "@/lib/tour";
import { useAppointments, useListParams, type AppointmentRow } from "@/lib/hooks/useAppointments";
import { formatDay, lagosToday } from "@/lib/utils/time";
import { otherParty } from "@/lib/notifications/notice";
import type { AppointmentStatus } from "@/lib/constants";

const PAGE_SIZE = 15;

const SCOPES = [
  { id: "all", label: "All" },
  { id: "today", label: "Today" },
  { id: "upcoming", label: "Upcoming" },
  { id: "past", label: "Past" },
];

const STATUS_FILTERS = [
  { id: "all", label: "Any status" },
  { id: "active", label: "Pending or confirmed" },
  { id: "pending", label: "Pending" },
  { id: "confirmed", label: "Confirmed" },
  { id: "completed", label: "Completed" },
  { id: "cancelled", label: "Cancelled" },
  { id: "no-show", label: "No-show" },
];

/** What each change does, said before it happens. Who is notified is added by ConfirmModal. */
const STATUS_WARNINGS: Record<string, string> = {
  cancelled: "The slot opens up for the next patient on the waitlist.",
  completed: "This closes the visit. It cannot be undone, and you can add notes afterwards.",
  "no-show": "The visit is marked as missed.",
  confirmed: "The visit is confirmed.",
};
const DONE_MESSAGES: Record<string, string> = {
  cancelled: "Appointment cancelled",
  completed: "Visit marked as completed",
  "no-show": "Marked as a no-show",
  confirmed: "Appointment confirmed",
};

/** Doctor actions per status. Closed appointments have none. */
const DOCTOR_ACTIONS: Partial<Record<AppointmentStatus, { label: string; status: AppointmentStatus }[]>> = {
  pending: [
    { label: "Confirm", status: "confirmed" },
    { label: "Cancel", status: "cancelled" },
  ],
  confirmed: [
    { label: "Complete", status: "completed" },
    { label: "No-show", status: "no-show" },
    { label: "Cancel", status: "cancelled" },
  ],
};

/**
 * The buttons a row offers. They follow the server's rules (in
 * changeAppointmentStatus), so no button leads to an error: a visit is
 * closed (completed, no-show) only from its day on, confirmed only before it
 * starts, and a patient cancels only before it starts.
 */
function actionsFor(appt: AppointmentRow, role: string, now = Date.now()) {
  const started = new Date(appt.startsAt).getTime() <= now;
  const dayHasCome = appt.date.slice(0, 10) <= lagosToday(new Date(now));
  if (role === "doctor") {
    return (DOCTOR_ACTIONS[appt.status] ?? []).filter((a) =>
      a.status === "confirmed" ? !started : a.status === "completed" || a.status === "no-show" ? dayHasCome : true,
    );
  }
  if (role === "patient" && (appt.status === "pending" || appt.status === "confirmed") && !started) {
    return [{ label: "Cancel", status: "cancelled" as const }];
  }
  return [];
}

const startTime = (timeSlot: string) => timeSlot.slice(0, 5);

function DetailSheet({ appointment, onClose }: { appointment: AppointmentRow | null; onClose: () => void }) {
  return (
    <Sheet open={!!appointment} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="data-[side=right]:w-full data-[side=right]:sm:max-w-md">
        {appointment && (
          <>
            <SheetHeader>
              <SheetTitle>Appointment</SheetTitle>
              <SheetDescription>
                {formatDay(appointment.date)} at {startTime(appointment.timeSlot)}
              </SheetDescription>
            </SheetHeader>
            <div className="space-y-5 px-4 text-sm">
              <dl className="grid grid-cols-2 gap-4">
                {[
                  ["Patient", appointment.patientId?.name],
                  ["Doctor", appointment.doctorId?.name],
                  ["Clinic", appointment.clinicId?.name],
                  ["Time", appointment.timeSlot],
                  ["No-show risk", appointment.noShowRisk != null ? formatPercent(appointment.noShowRisk) : undefined],
                  [
                    "Booked on",
                    new Date(appointment.createdAt).toLocaleDateString("en-GB", {
                      day: "numeric",
                      month: "short",
                      year: "numeric",
                    }),
                  ],
                ].map(([label, value]) => (
                  <div key={label}>
                    <dt className="text-[13px] text-muted-foreground">{label}</dt>
                    <dd className="mt-0.5 font-medium">{value || "–"}</dd>
                  </div>
                ))}
              </dl>
              <div>
                <p className="mb-1 text-[13px] text-muted-foreground">Status</p>
                <StatusBadge status={appointment.status} />
              </div>
              {appointment.reason && (
                <div>
                  <p className="mb-1 text-[13px] text-muted-foreground">Reason for the visit</p>
                  <p className="rounded-lg bg-muted p-3">{appointment.reason}</p>
                </div>
              )}
            </div>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

// useSearchParams needs a Suspense boundary (Next.js docs).
export default function AppointmentsPage() {
  return (
    <Suspense fallback={<DataCard loading />}>
      <AppointmentsList />
    </Suspense>
  );
}

function AppointmentsList() {
  // UI hints only: every API route re-checks role and clinic from the session cookie.
  const { role, clinicId } = useSession();
  const { query, update } = useListParams();
  const { data, error, isValidating, changeStatus } = useAppointments({ ...query, limit: PAGE_SIZE });
  const appointments = data?.items ?? [];

  const [busy, setBusy] = useState(false);
  const [selected, setSelected] = useState<AppointmentRow | null>(null);
  const [pendingChange, setPendingChange] = useState<{ id: string; status: AppointmentStatus } | null>(null);

  async function executeStatusChange(id: string, status: AppointmentStatus) {
    setPendingChange(null);
    setBusy(true);
    try {
      await changeStatus(id, status);
      toast.success(DONE_MESSAGES[status] ?? "Saved");
    } catch (err) {
      toast.error((err as Error).message || "That did not work. Please try again.");
    } finally {
      setBusy(false);
    }
  }

  /** The row's buttons, or nothing. */
  function Actions({ appt, className }: { appt: AppointmentRow; className?: string }) {
    if (role === "doctor" && appt.status === "completed") {
      return (
        <Button variant={appt.hasVisitRecord ? "ghost" : "outline"} size="sm" asChild>
          <Link href={`/dashboard/visit/${appt._id}`}>{appt.hasVisitRecord ? "View notes" : "Add notes"}</Link>
        </Button>
      );
    }
    const actions = actionsFor(appt, role);
    if (!actions.length || appt.patientId?.transferred) return null;
    return (
      <div className={cn("flex flex-wrap justify-end gap-1.5", className)}>
        {actions.map((action) => (
          <Button
            key={action.status}
            size="sm"
            variant={
              action.status === "cancelled"
                ? "destructive"
                : action.status === "confirmed" || action.status === "completed"
                  ? "default"
                  : "outline"
            }
            disabled={busy}
            onClick={() => setPendingChange({ id: appt._id, status: action.status })}
          >
            {action.label}
          </Button>
        ))}
      </div>
    );
  }

  /** The other party's name; opens the details, by mouse or keyboard. */
  function OpenButton({ appt }: { appt: AppointmentRow }) {
    return (
      <button
        type="button"
        onClick={() => setSelected(appt)}
        className="text-left font-medium underline-offset-4 hover:underline"
      >
        {(showPatient ? appt.patientId?.name : appt.doctorId?.name) || "–"}
      </button>
    );
  }

  const tourSteps = TOURS[role as keyof typeof TOURS]?.appointments ?? [];
  const showPatient = role !== "patient";
  // Admins read the list but never change a booking, so they get no actions column.
  const showActions = role !== "admin";
  const filtered = Boolean(query.q || query.status || query.scope);

  const content = (
    <div className="space-y-4">
      {tourSteps.length > 0 && <PageTour tourId={`${role}-appointments`} steps={tourSteps} />}

      {/* All filters in one row above the list they scope. */}
      <div className="flex flex-wrap items-center gap-3">
        <Tabs value={query.scope ?? "all"} onValueChange={(scope) => update({ scope: scope === "all" ? "" : scope })}>
          <TabsList aria-label="When">
            {SCOPES.map((s) => (
              <TabsTrigger key={s.id} value={s.id}>
                {s.label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <div className="min-w-52 flex-1">
          <SearchInput
            placeholder={
              role === "patient" ? "Search by doctor" : role === "doctor" ? "Search by patient" : "Search by patient or doctor"
            }
            defaultValue={query.q ?? ""}
            onSearch={(q) => update({ q })}
          />
        </div>
        <div className="flex w-full gap-3 sm:w-auto">
          <Select value={query.status ?? "all"} onValueChange={(status) => update({ status: status === "all" ? "" : status })}>
            <SelectTrigger aria-label="Status" className="flex-1 sm:w-48 sm:flex-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {STATUS_FILTERS.map((s) => (
                <SelectItem key={s.id} value={s.id}>
                  {s.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <Select value={query.sort ?? "newest"} onValueChange={(sort) => update({ sort: sort === "newest" ? "" : sort })}>
            <SelectTrigger aria-label="Order" className="flex-1 sm:w-40 sm:flex-none">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="newest">Latest first</SelectItem>
              <SelectItem value="oldest">Earliest first</SelectItem>
            </SelectContent>
          </Select>
        </div>
        {role !== "admin" && (
          <Button asChild className="w-full sm:w-auto">
            <Link href="/dashboard/appointments/new">
              <CirclePlus /> {role === "patient" ? "Book a visit" : "Book for patient"}
            </Link>
          </Button>
        )}
      </div>

      <DataCard flush>
        {error && !data ? (
          <p className="p-5 text-sm text-error-text" role="alert">
            {error.message}
          </p>
        ) : !data ? (
          <div className="space-y-3 p-5" aria-busy="true" aria-label="Loading appointments">
            {Array.from({ length: 6 }, (_, i) => (
              <Skeleton key={i} className="h-9 w-full" />
            ))}
          </div>
        ) : appointments.length === 0 ? (
          <EmptyNote
            action={
              filtered ? (
                <Button variant="outline" onClick={() => update({ q: "", status: "", scope: "" })}>
                  Clear the filters
                </Button>
              ) : role === "patient" ? (
                <Button asChild>
                  <Link href="/dashboard/appointments/new">Book a visit</Link>
                </Button>
              ) : undefined
            }
          >
            {filtered ? "No appointments match these filters." : "No appointments yet."}
          </EmptyNote>
        ) : (
          <div className={cn("transition-opacity", isValidating && "opacity-60")} aria-busy={isValidating}>
            {/* Phones: one stacked row per appointment, so status and buttons are never off-screen. */}
            <ul className="divide-y divide-border md:hidden">
              {appointments.map((appt) => (
                <li key={appt._id} className="space-y-2.5 px-4 py-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <OpenButton appt={appt} />
                      <p className="mt-0.5 text-[13px] text-muted-foreground">
                        {formatDay(appt.date)} · <span className="font-mono tabular-nums">{startTime(appt.timeSlot)}</span>
                        {role === "admin" && appt.doctorId?.name && <> · {appt.doctorId.name}</>}
                      </p>
                    </div>
                    <StatusBadge status={appt.status} />
                  </div>
                  {showActions && <Actions appt={appt} className="justify-start" />}
                </li>
              ))}
            </ul>

            <div className="hidden md:block">
              <Table className="min-w-160">
                <TableHeader>
                  <TableRow>
                    {/* Each role sees the other party; only admins need both names. */}
                    <TableHead className="pl-5">{showPatient ? "Patient" : "Doctor"}</TableHead>
                    {role === "admin" && <TableHead>Doctor</TableHead>}
                    <TableHead>Date</TableHead>
                    <TableHead>Time</TableHead>
                    <TableHead>Status</TableHead>
                    {showActions && (
                      <TableHead className="pr-5 text-right">
                        <span className="sr-only">Actions</span>
                      </TableHead>
                    )}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {appointments.map((appt) => (
                    <TableRow key={appt._id}>
                      <TableCell className="pl-5">
                        <OpenButton appt={appt} />
                      </TableCell>
                      {role === "admin" && <TableCell className="text-muted-foreground">{appt.doctorId?.name || "–"}</TableCell>}
                      <TableCell>{formatDay(appt.date)}</TableCell>
                      <TableCell className="font-mono tabular-nums">{startTime(appt.timeSlot)}</TableCell>
                      <TableCell>
                        <StatusBadge status={appt.status} />
                      </TableCell>
                      {showActions && (
                        <TableCell className="pr-5 text-right">
                          <Actions appt={appt} />
                        </TableCell>
                      )}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}
      </DataCard>

      <Pagination
        currentPage={data?.page ?? 1}
        totalPages={data?.totalPages ?? 1}
        onPageChange={(page) => update({ page })}
        summary={data && `${formatNumber(data.total)} appointment${data.total === 1 ? "" : "s"}${filtered ? " match" : ""}`}
      />

      <DetailSheet appointment={selected} onClose={() => setSelected(null)} />

      {pendingChange && (
        <ConfirmModal
          title={`${statusLabel(pendingChange.status)}?`}
          message={STATUS_WARNINGS[pendingChange.status] || "Are you sure?"}
          // A cancel reaches the other side of the visit; every other change reaches the patient.
          notify={pendingChange.status === "cancelled" ? otherParty(role) : "patient"}
          confirmText={pendingChange.status === "cancelled" ? "Yes, cancel it" : "Yes, go ahead"}
          cancelText="Not now"
          danger={pendingChange.status === "cancelled"}
          onConfirm={() => executeStatusChange(pendingChange.id, pendingChange.status)}
          onCancel={() => setPendingChange(null)}
        />
      )}
    </div>
  );

  // Patients see their own appointments wherever they were booked.
  if (role === "patient") return content;
  return (
    <ClinicGuard hasClinic={!!clinicId} role={role}>
      {content}
    </ClinicGuard>
  );
}
