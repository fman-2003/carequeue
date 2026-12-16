"use client";

import { useState } from "react";
import Link from "next/link";
import useSWR from "swr";
import { ArrowRight, CalendarClock, CalendarDays, Gauge, Hospital, Stethoscope, UserX } from "lucide-react";
import { cn } from "@/lib/utils";
import { useSession } from "@/components/layout/SessionProvider";
import ClinicGuard from "@/components/ClinicGuard";
import PageTour from "@/components/ui/PageTour";
import { Button } from "@/components/ui/button";
import { useAnalytics } from "@/lib/hooks/useAnalytics";
import { fetcher } from "@/lib/hooks/fetcher";
import { doctorTitle } from "@/lib/utils/text";
import { TOURS } from "@/lib/tour";
import { StatCard } from "@/components/dashboard/StatCard";
import { TrendChart, type TrendPoint } from "@/components/dashboard/TrendChart";
import { DonutCard, type Slice } from "@/components/dashboard/DonutCard";
import { BarList } from "@/components/dashboard/BarList";
import { PeakHoursHeatmap } from "@/components/dashboard/PeakHoursHeatmap";
import { RangeControl } from "@/components/dashboard/RangeControl";
import { Timeline } from "@/components/dashboard/Timeline";
import { DataCard } from "@/components/dashboard/DataCard";
import { PrivacyNote } from "@/components/doctor/PrivacyNote";
import { DOCTOR_STATUS_URL, type DoctorStatus } from "@/components/doctor/types";
import { Skeleton } from "@/components/ui/skeleton";
import { StatusBadge } from "@/components/dashboard/StatusBadge";
import { formatNumber, formatPercent, shortDate, trendOf } from "@/components/dashboard/format";
import type { AdminAnalytics, AnalyticsRange, DoctorAnalytics, PatientAnalytics } from "@/lib/services/analytics.service";

/*
 * The overview, per role. Every figure comes from /api/analytics, worked out
 * in the database; this page only lays it out.
 */

/** Status slices in the chart palette's checked order (neighbours stay apart). */
const STATUS_SLICES = [
  { status: "completed", label: "Completed", color: "var(--chart-1)" },
  { status: "pending", label: "Pending", color: "var(--chart-2)" },
  { status: "confirmed", label: "Confirmed", color: "var(--chart-3)" },
  { status: "no-show", label: "No-show", color: "var(--chart-4)" },
  { status: "cancelled", label: "Cancelled", color: "var(--chart-5)" },
];

const toTrend = (trend: AdminAnalytics["trend"]): TrendPoint[] =>
  trend.map((d) => ({ label: shortDate(d.date), value: d.count, previous: d.previous }));
const toSlices = (split: AdminAnalytics["statusSplit"]): Slice[] =>
  STATUS_SLICES.map((s) => ({ label: s.label, color: s.color, value: split.find((x) => x.status === s.status)?.count ?? 0 }));
const startTime = (timeSlot: string) => timeSlot.slice(0, 5);
const days = (n: number | null) => (n == null ? "–" : `${n.toFixed(1)} days`);

type Kpis = AdminAnalytics["kpis"];
/** The four headline figures staff see, with their change against the period before. */
function staffCards(k: Kpis) {
  return [
    { label: "Bookings", value: formatNumber(k.bookings.value ?? 0), trend: trendOf(k.bookings.value, k.bookings.previous, { kind: "count" }), hint: "cancelled not counted", icon: CalendarDays, href: "/dashboard/appointments" },
    { label: "No-show rate", value: formatPercent(k.noShowRate.value), trend: trendOf(k.noShowRate.value, k.noShowRate.previous, { kind: "rate", lowerIsBetter: true }), icon: UserX },
    { label: "Slots used", value: formatPercent(k.slotUse.value), trend: trendOf(k.slotUse.value, k.slotUse.previous, { kind: "rate" }), icon: Gauge },
    { label: "Booked ahead", value: days(k.leadDays.value), trend: trendOf(k.leadDays.value, k.leadDays.previous, { kind: "count" }), hint: "on average", icon: CalendarClock },
  ];
}

function OverviewSkeleton({ cards = 4 }: { cards?: number }) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
        {Array.from({ length: cards }, (_, i) => (
          <StatCard key={i} label="" value="" loading />
        ))}
      </div>
      <div className="grid gap-4 lg:grid-cols-3">
        <DataCard className="lg:col-span-2" loading />
        <DataCard loading />
      </div>
    </div>
  );
}

function LoadError({ message }: { message?: string }) {
  return (
    <DataCard>
      <p className="text-sm text-error-text" role="alert">
        {message || "The figures could not be loaded."} Please refresh the page.
      </p>
    </DataCard>
  );
}

/** The period picker and the dates it covers, in one row above everything it filters. */
function Toolbar({ range, onChange, from, to }: { range: AnalyticsRange; onChange: (r: AnalyticsRange) => void; from?: string; to?: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3">
      <RangeControl value={range} onChange={onChange} />
      {from && to && (
        <p className="text-[13px] text-muted-foreground">
          {shortDate(from)} to {shortDate(to)}, against the {shortDate(from) === shortDate(to) ? "day" : "period"} before
        </p>
      )}
    </div>
  );
}

/** showDoctor: off on a doctor's own overview, where every row is theirs. */
function RiskList({ risk, showDoctor = true }: { risk: AdminAnalytics["risk"]; showDoctor?: boolean }) {
  return (
    <Timeline
      title="Most likely to miss"
      description={`Upcoming bookings scored ${formatPercent(risk.threshold)} or more by the no-show model. A reminder call helps.`}
      empty="No high-risk bookings coming up."
      items={risk.highest.map((a) => ({
        id: String(a._id),
        when: shortDate(a.date),
        title: a.patientId?.name ?? "Unknown patient",
        detail: showDoctor ? `${startTime(a.timeSlot)} with ${a.doctorId?.name ?? "a doctor"}` : startTime(a.timeSlot),
        aside: <span className="font-mono text-sm tabular-nums text-error-text">{formatPercent(a.noShowRisk ?? null)}</span>,
      }))}
    />
  );
}

function AdminOverview() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const { data, error, isValidating } = useAnalytics<AdminAnalytics>(range);

  if (error && !data) return <LoadError message={error.message} />;
  if (!data || data.role !== "admin") return <OverviewSkeleton />;

  const refreshing = isValidating;
  return (
    <div className="space-y-4">
      <PageTour tourId="admin-dashboard" steps={TOURS.admin.dashboard} />
      <Toolbar range={range} onChange={setRange} from={data.range.from} to={data.range.to} />

      {/* While a new period loads, the old figures stay, dimmed: no jump, no flash. */}
      <div className={cn("space-y-4 transition-opacity", refreshing && "opacity-60")} aria-busy={refreshing}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          {staffCards(data.kpis).map((card) => (
            <StatCard key={card.label} {...card} />
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <TrendChart className="lg:col-span-2" title="Bookings per day" description={`Last ${data.range.days} days`} points={toTrend(data.trend)} />
          <DonutCard title="By status" description="All bookings this period, cancelled included" slices={toSlices(data.statusSplit)} totalLabel="in total" />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <PeakHoursHeatmap {...data.peakHours} />
          <BarList
            title="No-show rate by doctor"
            description="Missed visits out of completed and missed"
            measure="no-show rate"
            max={1}
            empty="No finished visits in this period yet."
            rows={data.doctors.map((d) => ({
              id: d.doctorId,
              label: d.name,
              value: d.noShowRate ?? 0,
              display: formatPercent(d.noShowRate),
              note: `${formatNumber(d.bookings)} bookings · ${formatPercent(d.slotUse)} of slots`,
            }))}
          />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <RiskList risk={data.risk} />
          <DataCard title="Clinic flow" description="Today, the waitlist and patients moving clinic">
            <dl className="grid grid-cols-2 gap-x-6 gap-y-4 text-sm">
              {[
                ["Bookings today", data.today.total],
                ["Waiting to be confirmed", data.today.pending],
                ["On the waitlist now", data.waitlist.waiting],
                ["Slots refilled from the waitlist", data.waitlist.refilled],
                ["Patients who joined", data.transfers.in],
                ["Patients who left", data.transfers.out],
              ].map(([label, value]) => (
                <div key={label}>
                  <dt className="text-[13px] text-muted-foreground">{label}</dt>
                  <dd className="mt-0.5 font-heading text-2xl tabular-nums">{formatNumber(Number(value))}</dd>
                </div>
              ))}
            </dl>
          </DataCard>
        </div>
      </div>
    </div>
  );
}

function DoctorOverview() {
  const [range, setRange] = useState<AnalyticsRange>("30d");
  const { data, error, isValidating } = useAnalytics<DoctorAnalytics>(range);

  if (error && !data) return <LoadError message={error.message} />;
  if (!data || data.role !== "doctor") return <OverviewSkeleton />;

  const [bookings, noShow, slots] = staffCards(data.kpis);
  return (
    <div className="space-y-4">
      <PageTour tourId="doctor-dashboard" steps={TOURS.doctor.dashboard} />
      <Toolbar range={range} onChange={setRange} from={data.range.from} to={data.range.to} />

      <div className={cn("space-y-4 transition-opacity", isValidating && "opacity-60")} aria-busy={isValidating}>
        <div className="grid grid-cols-2 gap-3 sm:gap-4 xl:grid-cols-4">
          <StatCard label="Today" value={formatNumber(data.today.total)} hint={`${data.today.pending} to confirm`} icon={Stethoscope} />
          <StatCard {...bookings} label="My bookings" />
          <StatCard {...noShow} />
          <StatCard {...slots} />
        </div>

        <div className="grid gap-4 lg:grid-cols-3">
          <Timeline
            title="Today's schedule"
            empty="No appointments today."
            items={data.today.schedule.map((a) => ({
              id: String(a._id),
              when: startTime(a.timeSlot),
              title: a.patientId?.name ?? "Unknown patient",
              detail: a.noShowRisk != null && a.noShowRisk >= data.risk.threshold ? `High no-show risk (${formatPercent(a.noShowRisk)})` : undefined,
              aside: <StatusBadge status={a.status} />,
            }))}
            footer={
              <Link href="/dashboard/appointments?scope=today" className="inline-flex items-center gap-1 font-medium text-primary hover:underline">
                All of today <ArrowRight className="size-3.5" aria-hidden="true" />
              </Link>
            }
          />
          <TrendChart className="lg:col-span-2" title="My bookings per day" description={`Last ${data.range.days} days`} points={toTrend(data.trend)} />
        </div>

        <div className="grid gap-4 lg:grid-cols-2">
          <DonutCard title="By status" description="All my bookings this period, cancelled included" slices={toSlices(data.statusSplit)} totalLabel="in total" />
          <RiskList risk={data.risk} showDoctor={false} />
        </div>
      </div>
    </div>
  );
}

function PatientOverview() {
  const { data, error } = useAnalytics<PatientAnalytics>();

  if (error && !data) return <LoadError message={error.message} />;
  // Data from another role (an old cache entry) is not ours: wait for the fresh fetch.
  if (!data || data.role !== "patient") return <OverviewSkeleton cards={3} />;

  const next = data.upcoming[0];
  return (
    <div className="space-y-4">
      <PageTour tourId="patient-dashboard" steps={TOURS.patient.dashboard} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Next visit"
          value={next ? shortDate(next.date) : "None booked"}
          hint={next ? `${startTime(next.timeSlot)} with ${next.doctorId?.name ?? "your doctor"}` : undefined}
          icon={CalendarDays}
          href={next ? "/dashboard/appointments?scope=upcoming" : "/dashboard/appointments/new"}
        />
        <StatCard label="Completed visits" value={formatNumber(data.visits)} icon={Stethoscope} href="/dashboard/my-records" />
        <StatCard label="Clinics that have seen you" value={formatNumber(data.clinicsVisited.length)} hint="One record follows you" icon={Hospital} />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="lg:col-span-2">
          <Timeline
            title="Coming up"
            empty={
              <>
                No visits booked.{" "}
                <Link href="/dashboard/appointments/new" className="font-medium text-primary hover:underline">
                  Book one
                </Link>
              </>
            }
            items={data.upcoming.map((a) => ({
              id: String(a._id),
              when: shortDate(a.date),
              title: a.doctorId?.name ?? "Your doctor",
              detail: `${startTime(a.timeSlot)} at ${a.clinicId?.name ?? "your clinic"}`,
              aside: <StatusBadge status={a.status} />,
            }))}
          />
        </div>

        <MyDoctorCard />
      </div>

      <Timeline
        title="Where you have been seen"
        description="Your record follows you to every CareQueue clinic"
        empty="No completed visits yet."
        items={data.clinicsVisited.map((c) => ({
          id: String(c.clinicId),
          when: shortDate(c.lastVisit),
          title: c.name ?? "A clinic",
          detail: `${c.visits} visit${c.visits === 1 ? "" : "s"}, the last on ${shortDate(c.lastVisit)}`,
        }))}
      />
    </div>
  );
}

/** The patient's doctor, a request still waiting, or what having no doctor means. */
function MyDoctorCard() {
  const { data } = useSWR<DoctorStatus>(DOCTOR_STATUS_URL, fetcher);
  return (
    <DataCard title="My doctor" description="Your doctor sees your full record and takes your bookings">
      {!data ? (
        <Skeleton className="h-24 w-full" />
      ) : (
        <div className="flex flex-1 flex-col items-start justify-between gap-4 text-sm">
          {data.doctor ? (
            <div className="space-y-1">
              <p className="font-heading text-lg">{doctorTitle(data.doctor.name)}</p>
              {data.doctor.hours && <p className="text-muted-foreground">Works {data.doctor.hours}</p>}
              {data.doctor.email && <p className="text-muted-foreground">{data.doctor.email}</p>}
              {data.doctor.phone && <p className="text-muted-foreground">{data.doctor.phone}</p>}
            </div>
          ) : (
            <PrivacyNote clinicName={data.clinicName} />
          )}
          {data.pending && (
            <p className="text-muted-foreground">
              Waiting for {doctorTitle(data.pending.doctorName)} to accept you. Booking is paused until they answer.
            </p>
          )}
          <Button variant="outline" asChild>
            <Link href="/dashboard/settings">{data.doctor ? "Change doctor" : "Choose a doctor"}</Link>
          </Button>
        </div>
      )}
    </DataCard>
  );
}

export default function DashboardPage() {
  const { role, clinicId } = useSession();
  return (
    <ClinicGuard hasClinic={!!clinicId} role={role}>
      {role === "admin" && <AdminOverview />}
      {role === "doctor" && <DoctorOverview />}
      {role === "patient" && <PatientOverview />}
    </ClinicGuard>
  );
}
