import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import Clinic from "@/lib/models/Clinic";
import User from "@/lib/models/User";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import Waitlist from "@/lib/models/Waitlist";
import PredictionModel, { NO_SHOW_MODEL } from "@/lib/models/PredictionModel";
import { AppError } from "@/lib/security/errors";
import { visiblePatient } from "@/lib/auth/access";
import { doctorSlots, doctorWorksOn, type ClinicHours, type DoctorSchedule } from "@/lib/utils/schedule";
import { addDays, lagosToday, slotTimes } from "@/lib/utils/time";
import { ACTIVE_STATUSES, APPOINTMENT_STATUSES } from "@/lib/constants";

/**
 * Dashboard numbers, worked out in the database.
 *
 * The old dashboard downloaded every appointment (three times) and counted
 * in the browser. Here one aggregation returns a few KB: counts per status
 * for this period and the one before, a daily trend, peak hours and risk
 * bands. Days and hours are read in Lagos time, from `startsAt`.
 */

export const ANALYTICS_RANGES = { "7d": 7, "30d": 30, "90d": 90 } as const;
export type AnalyticsRange = keyof typeof ANALYTICS_RANGES;

type Viewer = { userId: string; role: string; clinicId?: string };

type NamedRef = { _id: unknown; name: string } | null;
type ScheduleRow = {
  _id: unknown;
  timeSlot: string;
  startsAt: Date;
  status: string;
  noShowRisk?: number;
  patientId: (NamedRef & { clinicId?: unknown }) | null;
};
type RiskRow = ScheduleRow & { date: Date; doctorId: NamedRef };
type UpcomingRow = { _id: unknown; date: Date; timeSlot: string; startsAt: Date; status: string; doctorId: NamedRef; clinicId: NamedRef };

const TZ = "Africa/Lagos";
const DAY_MS = 24 * 60 * 60 * 1000;
const oid = (id: string) => new mongoose.Types.ObjectId(id);
const dayStart = (ymd: string) => slotTimes(ymd, "00:00 - 00:01").startsAt;

/** The period ends tonight; the previous period is the same length just before it. */
function periodOf(days: number) {
  const lastDay = lagosToday();
  const firstDay = addDays(lastDay, -(days - 1));
  return {
    days,
    firstDay,
    lastDay,
    from: dayStart(firstDay),
    to: dayStart(addDays(lastDay, 1)),
    prevFirstDay: addDays(firstDay, -days),
    prevFrom: dayStart(addDays(firstDay, -days)),
  };
}
type Period = ReturnType<typeof periodOf>;

// ─── the aggregation ─────────────────────────────────────────────────

const notCancelled = { $ne: ["$status", "cancelled"] };
const countIf = (condition: unknown) => ({ $sum: { $cond: [condition, 1, 0] } });

function facets(p: Period, threshold: number, withDoctors: boolean) {
  const inPeriod = { startsAt: { $gte: p.from, $lt: p.to } };
  const todayStart = dayStart(p.lastDay);

  return {
    // Per status, for this period and the previous one.
    byStatus: [
      { $match: { startsAt: { $lt: p.to } } },
      {
        $group: {
          _id: { current: { $gte: ["$startsAt", p.from] }, status: "$status" },
          count: { $sum: 1 },
          // How far ahead people book: start time minus booking time.
          leadMs: { $sum: { $subtract: ["$startsAt", "$createdAt"] } },
        },
      },
    ],
    // Bookings per day, both periods (the client lines them up).
    trend: [
      { $match: { startsAt: { $lt: p.to }, status: { $ne: "cancelled" } } },
      { $group: { _id: { $dateToString: { date: "$startsAt", format: "%Y-%m-%d", timezone: TZ } }, count: { $sum: 1 } } },
    ],
    // Day of week (0 = Sunday) by hour, in Lagos time.
    peakHours: [
      { $match: { ...inPeriod, status: { $ne: "cancelled" } } },
      {
        $group: {
          _id: {
            day: { $subtract: [{ $dayOfWeek: { date: "$startsAt", timezone: TZ } }, 1] },
            hour: { $hour: { date: "$startsAt", timezone: TZ } },
          },
          count: { $sum: 1 },
        },
      },
    ],
    // Upcoming bookings by no-show risk. "High" is the model's own threshold.
    riskBands: [
      { $match: { startsAt: { $gte: new Date() }, status: { $in: ACTIVE_STATUSES }, noShowRisk: { $ne: null } } },
      {
        $group: {
          _id: {
            $switch: {
              branches: [
                { case: { $gte: ["$noShowRisk", threshold] }, then: "high" },
                { case: { $gte: ["$noShowRisk", threshold - 0.2] }, then: "medium" },
              ],
              default: "low",
            },
          },
          count: { $sum: 1 },
        },
      },
    ],
    today: [
      { $match: { startsAt: { $gte: todayStart, $lt: p.to } } },
      { $group: { _id: "$status", count: { $sum: 1 } } },
    ],
    ...(withDoctors && {
      doctors: [
        { $match: inPeriod },
        {
          $group: {
            _id: "$doctorId",
            booked: countIf(notCancelled),
            completed: countIf({ $eq: ["$status", "completed"] }),
            noShow: countIf({ $eq: ["$status", "no-show"] }),
          },
        },
      ],
    }),
  };
}

type Counted<K> = { _id: K; count: number };
type FacetResult = {
  byStatus: (Counted<{ current: boolean; status: string }> & { leadMs: number })[];
  trend: Counted<string>[];
  peakHours: Counted<{ day: number; hour: number }>[];
  riskBands: Counted<string>[];
  today: Counted<string>[];
  doctors?: { _id: unknown; booked: number; completed: number; noShow: number }[];
};

async function runFacets(scope: Record<string, unknown>, p: Period, threshold: number, withDoctors: boolean) {
  const [result] = await Appointment.aggregate<FacetResult>([
    // Uses the {clinicId|doctorId|patientId, startsAt} indexes.
    { $match: { ...scope, startsAt: { $gte: p.prevFrom } } },
    { $facet: facets(p, threshold, withDoctors) },
  ]);
  return result;
}

// ─── turning counts into figures ─────────────────────────────────────

const rate = (part: number, whole: number) => (whole ? part / whole : null);

function summarize(rows: FacetResult["byStatus"], current: boolean) {
  const mine = rows.filter((r) => r._id.current === current);
  const count = (status: string) => mine.find((r) => r._id.status === status)?.count ?? 0;
  const completed = count("completed");
  const noShow = count("no-show");
  const cancelled = count("cancelled");
  const booked = completed + noShow + count("pending") + count("confirmed");
  const leadMs = mine.filter((r) => r._id.status !== "cancelled").reduce((sum, r) => sum + r.leadMs, 0);

  return {
    bookings: booked,
    completionRate: rate(completed, completed + noShow),
    noShowRate: rate(noShow, completed + noShow),
    cancellationRate: rate(cancelled, booked + cancelled),
    leadDays: booked ? leadMs / booked / DAY_MS : null,
  };
}

/** Each figure next to the same figure for the previous period. */
function compare<T extends Record<string, number | null>>(current: T, previous: T) {
  const out = {} as { [K in keyof T]: { value: T[K]; previous: T[K] } };
  for (const key of Object.keys(current) as (keyof T)[]) {
    out[key] = { value: current[key], previous: previous[key] };
  }
  return out;
}

function statusSplit(rows: FacetResult["byStatus"]) {
  return APPOINTMENT_STATUSES.map((status) => ({
    status,
    count: rows.find((r) => r._id.current && r._id.status === status)?.count ?? 0,
  }));
}

/** One point per day of the period, with the matching day of the previous period. */
function dailyTrend(rows: FacetResult["trend"], p: Period) {
  const byDay = new Map(rows.map((r) => [r._id, r.count]));
  return Array.from({ length: p.days }, (_, i) => ({
    date: addDays(p.firstDay, i),
    count: byDay.get(addDays(p.firstDay, i)) ?? 0,
    previous: byDay.get(addDays(p.prevFirstDay, i)) ?? 0,
  }));
}

function riskBands(rows: FacetResult["riskBands"]) {
  return (["low", "medium", "high"] as const).map((band) => ({
    band,
    count: rows.find((r) => r._id === band)?.count ?? 0,
  }));
}

function todayCounts(rows: FacetResult["today"]) {
  const count = (status: string) => rows.find((r) => r._id === status)?.count ?? 0;
  return {
    total: rows.filter((r) => r._id !== "cancelled").reduce((sum, r) => sum + r.count, 0),
    pending: count("pending"),
    confirmed: count("confirmed"),
  };
}

/** Bookable slots one doctor has over a run of days, inside their own days and hours. */
function slotsPerDoctor(clinic: ClinicHours, firstDay: string, days: number, schedule?: DoctorSchedule | null) {
  const perDay = doctorSlots(clinic, schedule).length;
  let open = 0;
  for (let i = 0; i < days; i++) if (doctorWorksOn(addDays(firstDay, i), clinic, schedule)) open++;
  return perDay * open;
}

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

async function readThreshold() {
  const model = await PredictionModel.findOne({ name: NO_SHOW_MODEL }).select("threshold").lean<{ threshold?: number }>();
  return model?.threshold ?? 0.5;
}

/** The highest-risk upcoming bookings, names hidden for patients who moved. */
async function topRisk(scope: Record<string, unknown>, threshold: number, viewer: Viewer) {
  const rows = await Appointment.find({
    ...scope,
    startsAt: { $gte: new Date() },
    status: { $in: ACTIVE_STATUSES },
    noShowRisk: { $gte: threshold },
  })
    .sort({ noShowRisk: -1 })
    .limit(5)
    .populate("patientId", "name phone clinicId")
    .populate("doctorId", "name")
    .select("date timeSlot startsAt status noShowRisk patientId doctorId")
    .lean<RiskRow[]>();
  return rows.map((r) => ({ ...r, patientId: visiblePatient(r.patientId, viewer) }));
}

// ─── per role ────────────────────────────────────────────────────────

async function adminAnalytics(viewer: Viewer & { clinicId: string }, p: Period) {
  const clinicId = oid(viewer.clinicId);
  const [threshold, clinic, doctors] = await Promise.all([
    readThreshold(),
    Clinic.findById(clinicId).select("openingTime closingTime slotDurationMinutes workingDays").lean<ClinicHours>(),
    User.find({ role: "doctor", clinicId })
      .select("name schedule")
      .sort({ name: 1 })
      .lean<{ _id: unknown; name: string; schedule?: DoctorSchedule | null }[]>(),
  ]);
  if (!clinic) throw new AppError("Clinic not found", 404);

  const [facet, highRisk, transfersIn, transfersOut, refilled, waiting] = await Promise.all([
    runFacets({ clinicId }, p, threshold, true),
    topRisk({ clinicId }, threshold, viewer),
    ClinicTransfer.countDocuments({ toClinicId: clinicId, createdAt: { $gte: p.from, $lt: p.to } }),
    ClinicTransfer.countDocuments({ fromClinicId: clinicId, createdAt: { $gte: p.from, $lt: p.to } }),
    Waitlist.countDocuments({ clinicId, status: "accepted", updatedAt: { $gte: p.from, $lt: p.to } }),
    Waitlist.countDocuments({ clinicId, status: "waiting" }),
  ]);

  const current = summarize(facet.byStatus, true);
  const previous = summarize(facet.byStatus, false);
  // Each doctor's own hours. Today's hours are used for the earlier period
  // too, and doctors who joined later make it look a little less full.
  const capacityOf = (firstDay: string) => doctors.map((d) => slotsPerDoctor(clinic, firstDay, p.days, d.schedule));
  const capacities = capacityOf(p.firstDay);

  return {
    role: "admin" as const,
    range: { days: p.days, from: p.firstDay, to: p.lastDay },
    kpis: compare(
      { ...current, slotUse: rate(current.bookings, sum(capacities)) },
      { ...previous, slotUse: rate(previous.bookings, sum(capacityOf(p.prevFirstDay))) },
    ),
    trend: dailyTrend(facet.trend, p),
    statusSplit: statusSplit(facet.byStatus),
    doctors: doctors.map((doctor, i) => {
      const row = facet.doctors?.find((d) => String(d._id) === String(doctor._id));
      return {
        doctorId: String(doctor._id),
        name: doctor.name,
        bookings: row?.booked ?? 0,
        noShowRate: rate(row?.noShow ?? 0, (row?.noShow ?? 0) + (row?.completed ?? 0)),
        slotUse: rate(row?.booked ?? 0, capacities[i]),
      };
    }),
    peakHours: {
      openingTime: clinic.openingTime,
      closingTime: clinic.closingTime,
      workingDays: clinic.workingDays ?? [1, 2, 3, 4, 5],
      cells: facet.peakHours.map((c) => ({ ...c._id, count: c.count })),
    },
    risk: { threshold, bands: riskBands(facet.riskBands), highest: highRisk },
    transfers: { in: transfersIn, out: transfersOut },
    waitlist: { refilled, waiting },
    today: todayCounts(facet.today),
  };
}

async function doctorAnalytics(viewer: Viewer & { clinicId: string }, p: Period) {
  const scope = { doctorId: oid(viewer.userId), clinicId: oid(viewer.clinicId) };
  const [threshold, clinic, me] = await Promise.all([
    readThreshold(),
    Clinic.findById(scope.clinicId).select("openingTime closingTime slotDurationMinutes workingDays").lean<ClinicHours>(),
    User.findById(viewer.userId).select("schedule").lean<{ schedule?: DoctorSchedule | null }>(),
  ]);

  const [facet, highRisk, schedule] = await Promise.all([
    runFacets(scope, p, threshold, false),
    topRisk(scope, threshold, viewer),
    // Today's list, in time order.
    Appointment.find({ ...scope, startsAt: { $gte: dayStart(p.lastDay), $lt: p.to }, status: { $ne: "cancelled" } })
      .sort({ startsAt: 1 })
      .populate("patientId", "name clinicId")
      .select("timeSlot startsAt status noShowRisk patientId")
      .lean<ScheduleRow[]>(),
  ]);

  const current = summarize(facet.byStatus, true);
  const previous = summarize(facet.byStatus, false);
  const capacity = clinic ? slotsPerDoctor(clinic, p.firstDay, p.days, me?.schedule) : 0;
  const prevCapacity = clinic ? slotsPerDoctor(clinic, p.prevFirstDay, p.days, me?.schedule) : 0;

  return {
    role: "doctor" as const,
    range: { days: p.days, from: p.firstDay, to: p.lastDay },
    kpis: compare(
      { ...current, slotUse: rate(current.bookings, capacity) },
      { ...previous, slotUse: rate(previous.bookings, prevCapacity) },
    ),
    trend: dailyTrend(facet.trend, p),
    statusSplit: statusSplit(facet.byStatus),
    risk: { threshold, bands: riskBands(facet.riskBands), highest: highRisk },
    today: { ...todayCounts(facet.today), schedule: schedule.map((a) => ({ ...a, patientId: visiblePatient(a.patientId, viewer) })) },
  };
}

/** A patient's own picture: what is next, and where they have been seen. */
async function patientAnalytics(viewer: Viewer) {
  const patientId = oid(viewer.userId);
  const [upcoming, clinicsVisited] = await Promise.all([
    Appointment.find({ patientId, status: { $in: ACTIVE_STATUSES }, startsAt: { $gte: new Date() } })
      .sort({ startsAt: 1 })
      .limit(3)
      .populate("doctorId", "name")
      .populate("clinicId", "name")
      .select("date timeSlot startsAt status doctorId clinicId")
      .lean<UpcomingRow[]>(),
    Appointment.aggregate<{ clinicId: unknown; name: string; visits: number; lastVisit: Date }>([
      { $match: { patientId, status: "completed" } },
      { $group: { _id: "$clinicId", visits: { $sum: 1 }, lastVisit: { $max: "$startsAt" } } },
      { $lookup: { from: Clinic.collection.name, localField: "_id", foreignField: "_id", as: "clinic", pipeline: [{ $project: { name: 1 } }] } },
      { $project: { _id: 0, clinicId: "$_id", visits: 1, lastVisit: 1, name: { $first: "$clinic.name" } } },
      { $sort: { lastVisit: -1 } },
    ]),
  ]);

  return {
    role: "patient" as const,
    upcoming,
    visits: clinicsVisited.reduce((sum, c) => sum + c.visits, 0),
    clinicsVisited,
  };
}

export async function getAnalytics(viewer: Viewer, range: AnalyticsRange) {
  await connectDB();
  const p = periodOf(ANALYTICS_RANGES[range]);

  if (viewer.role === "patient") return patientAnalytics(viewer);
  if (!viewer.clinicId) throw new AppError("Join or create a clinic to see analytics", 403);
  const staff = { ...viewer, clinicId: viewer.clinicId };
  if (viewer.role === "admin") return adminAnalytics(staff, p);
  if (viewer.role === "doctor") return doctorAnalytics(staff, p);
  throw new AppError("Forbidden", 403);
}

export type AdminAnalytics = Awaited<ReturnType<typeof adminAnalytics>>;
export type DoctorAnalytics = Awaited<ReturnType<typeof doctorAnalytics>>;
export type PatientAnalytics = Awaited<ReturnType<typeof patientAnalytics>>;
export type Analytics = AdminAnalytics | DoctorAnalytics | PatientAnalytics;
