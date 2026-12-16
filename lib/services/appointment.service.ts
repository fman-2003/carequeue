import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import VisitRecord from "@/lib/models/VisitRecord";
import DoctorRequest from "@/lib/models/DoctorRequest";
import { AppError } from "@/lib/security/errors";
import { predictNoShow } from "@/lib/services/prediction.service";
import { afterBooking, afterStatusChange, type AppointmentLike } from "@/lib/services/appointment-events";
import { closeNotifications } from "@/lib/services/notification.service";
import { runInBackground } from "@/lib/utils/background";
import { isBookableSlot, type ClinicHours, type DoctorSchedule } from "@/lib/utils/generateSlots";
import { isPatientAtClinic, visiblePatient } from "@/lib/auth/access";
import { addDays, dateOnly, lagosToday, slotTimes, toYmd } from "@/lib/utils/time";
import { ACTIVE_STATUSES, type AppointmentStatus } from "@/lib/constants";
import type { Channel } from "@/lib/notifications/catalog";
import type { CreateAppointmentInput, ListAppointmentsQuery } from "@/lib/validations/appointment.schema";

/** Who is asking. Built from the verified session, never from the body. */
export type Viewer = { userId: string; role: string; clinicId?: string };

type Person = { _id: unknown; name: string; email?: string; phone?: string; clinicId?: unknown } | null;
type AppointmentRow = Omit<AppointmentLike, "patientId" | "doctorId"> & {
  patientId: Person | { _id: null; name: string; transferred: true };
  doctorId: Person;
  hasVisitRecord?: boolean;
};

// ─── reading ─────────────────────────────────────────────────────────

/**
 * The rows a viewer may see. Every role is constrained; anything else
 * gets nothing. Patients see their own bookings at every clinic, since
 * their history follows them.
 */
function scopeFor(viewer: Viewer): Record<string, unknown> | null {
  if (viewer.role === "doctor" && viewer.clinicId) return { doctorId: viewer.userId, clinicId: viewer.clinicId };
  if (viewer.role === "admin" && viewer.clinicId) return { clinicId: viewer.clinicId };
  if (viewer.role === "patient") return { patientId: viewer.userId };
  return null;
}

/** Makes user input match literally inside a RegExp (no injected patterns). */
function escapeRegex(text: string) {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

const dayStart = (ymd: string) => slotTimes(ymd, "00:00 - 00:01").startsAt;

function populateFor(viewer: Viewer) {
  // Patients get the doctor's name only; staff also get contact details.
  // The patient's clinicId is read to decide masking, then removed.
  const doctorFields = viewer.role === "patient" ? "name" : "name email phone";
  return [
    { path: "patientId", select: "name email phone clinicId" },
    { path: "doctorId", select: doctorFields },
    { path: "clinicId", select: "name" },
  ];
}

function present(row: AppointmentRow, viewer: Viewer): AppointmentRow {
  return { ...row, patientId: visiblePatient(row.patientId as Person, viewer) };
}

/**
 * One page of appointments. This is the fix for the old bug where every
 * appointment was sent to the browser and paged there: the database now
 * returns only `limit` rows, plus the total for the page buttons.
 */
export async function listAppointments(viewer: Viewer, query: ListAppointmentsQuery) {
  await connectDB();

  const empty = { items: [], page: 1, limit: query.limit, total: 0, totalPages: 1 };
  const scope = scopeFor(viewer);
  if (!scope) return empty;

  const filter: Record<string, unknown> = { ...scope };

  if (query.status === "active") filter.status = { $in: ACTIVE_STATUSES };
  else if (query.status) filter.status = query.status;

  if (query.doctorId && viewer.role === "admin") filter.doctorId = query.doctorId;

  // Time window: scope and from/to are combined by taking the tighter edge.
  const now = new Date();
  const today = lagosToday();
  const lower: Date[] = [];
  const upper: Date[] = [];
  if (query.scope === "today") {
    lower.push(dayStart(today));
    upper.push(dayStart(addDays(today, 1)));
  }
  if (query.scope === "upcoming") lower.push(now);
  if (query.scope === "past") upper.push(now);
  if (query.from) lower.push(dayStart(query.from));
  if (query.to) upper.push(dayStart(addDays(query.to, 1)));
  if (lower.length || upper.length) {
    filter.startsAt = {
      ...(lower.length && { $gte: new Date(Math.max(...lower.map(Number))) }),
      ...(upper.length && { $lt: new Date(Math.min(...upper.map(Number))) }),
    };
  }

  // Name search: find matching people first, then their appointments.
  if (query.q) {
    const name = new RegExp(escapeRegex(query.q), "i");
    const peopleFilter =
      viewer.role === "patient"
        ? { role: "doctor", name }
        : { clinicId: viewer.clinicId, role: { $in: ["patient", "doctor"] }, name };
    const people = await User.find(peopleFilter).select("_id").limit(200).lean<{ _id: unknown }[]>();
    const ids = people.map((p) => p._id);
    filter.$or = [{ patientId: { $in: ids } }, { doctorId: { $in: ids } }];
  }

  // Upcoming lists read soonest first; everything else newest first.
  const direction = (query.sort ?? (query.scope === "upcoming" ? "oldest" : "newest")) === "oldest" ? 1 : -1;
  const sort = { startsAt: direction, _id: direction } as const;

  const fetchPage = (page: number) =>
    Appointment.find(filter)
      .sort(sort)
      .skip((page - 1) * query.limit)
      .limit(query.limit)
      .populate(populateFor(viewer))
      .lean<AppointmentRow[]>();

  // Count and first fetch run in parallel. A page past the end is pulled
  // back to the last page (one extra query, only in that case).
  const [total, firstTry] = await Promise.all([Appointment.countDocuments(filter), fetchPage(query.page)]);
  const totalPages = Math.max(1, Math.ceil(total / query.limit));
  const page = Math.min(query.page, totalPages);
  let rows = page === query.page ? firstTry : await fetchPage(page);

  // Doctors see "Add notes" or "View notes": look up just this page.
  if (viewer.role === "doctor" && rows.length) {
    const withRecords = await VisitRecord.find({ appointmentId: { $in: rows.map((r) => r._id) } })
      .select("appointmentId")
      .lean<{ appointmentId: unknown }[]>();
    const recorded = new Set(withRecords.map((v) => String(v.appointmentId)));
    rows = rows.map((r) => ({ ...r, hasVisitRecord: recorded.has(String(r._id)) }));
  }

  return { items: rows.map((r) => present(r, viewer)), page, limit: query.limit, total, totalPages };
}

/** One appointment, for a viewer already cleared by authorizeAppointment. */
export async function getAppointmentForViewer(id: string, viewer: Viewer) {
  await connectDB();
  const row = await Appointment.findById(id).populate(populateFor(viewer)).lean<AppointmentRow>();
  if (!row) throw new AppError("Appointment not found", 404);
  return present(row, viewer);
}

// ─── booking ─────────────────────────────────────────────────────────

type BookableDoctor = { _id: unknown; name: string; schedule?: DoctorSchedule | null };

/**
 * With "any available doctor": the doctors free at that time, the one
 * with the fewest bookings that day first, so work is shared out. One query.
 */
async function leastBusyFirst(doctors: BookableDoctor[], date: string, timeSlot: string) {
  const startsAt = slotTimes(date, timeSlot).startsAt.getTime();
  const sameDay = await Appointment.find({
    doctorId: { $in: doctors.map((d) => d._id) },
    date: dateOnly(date),
    status: { $in: ACTIVE_STATUSES },
  })
    .select("doctorId startsAt")
    .lean<{ doctorId: unknown; startsAt: Date }[]>();

  const busy = new Set(sameDay.filter((a) => a.startsAt.getTime() === startsAt).map((a) => String(a.doctorId)));
  const load = new Map<string, number>();
  for (const a of sameDay) load.set(String(a.doctorId), (load.get(String(a.doctorId)) ?? 0) + 1);

  return doctors
    .filter((d) => !busy.has(String(d._id)))
    .sort((a, b) => (load.get(String(a._id)) ?? 0) - (load.get(String(b._id)) ?? 0));
}

/**
 * Books an appointment. The session decides who may book for whom: a
 * patient books for themselves; a doctor books their own patients, or
 * patients with no preferred doctor, with themselves. A patient with a
 * preferred doctor books only that doctor; one without may pick a doctor
 * or "any", and the app picks a free one. The slot must be inside the
 * doctor's own days and hours. Double booking is stopped by the unique
 * indexes on the collection, so two requests racing for one slot cannot
 * both succeed.
 */
export async function createAppointment(data: CreateAppointmentInput, viewer: Viewer) {
  await connectDB();

  if (viewer.role !== "patient" && viewer.role !== "doctor") {
    throw new AppError("Only patients and doctors can book appointments", 403);
  }
  if (!viewer.clinicId || data.clinicId !== viewer.clinicId) {
    throw new AppError("You can only book within your own clinic", 403);
  }
  if (viewer.role === "patient" && data.patientId !== viewer.userId) {
    throw new AppError("You can only book appointments for yourself", 403);
  }
  if (viewer.role === "doctor" && data.doctorId !== viewer.userId) {
    throw new AppError("Doctors book visits with themselves.", 403);
  }

  const now = new Date();
  const [patient, clinic, waiting] = await Promise.all([
    User.findOne({ _id: data.patientId, role: "patient", clinicId: viewer.clinicId })
      .select("preferredDoctorId")
      .lean<{ preferredDoctorId?: unknown }>(),
    Clinic.findOne({ _id: viewer.clinicId, isActive: true }).lean<ClinicHours>(),
    DoctorRequest.exists({ patientId: data.patientId, status: "pending", expiresAt: { $gt: now } }),
  ]);
  const preferred = patient?.preferredDoctorId ? String(patient.preferredDoctorId) : null;
  // A doctor only reaches their own patients and those with no doctor.
  // The same answer as "no such patient", so ids cannot be tested.
  if (!patient || (viewer.role === "doctor" && preferred && preferred !== viewer.userId)) {
    throw new AppError("Patient not found at this clinic", 404);
  }
  if (!clinic) throw new AppError("Clinic not found", 404);

  // A request for a new doctor is waiting: booking now could break the
  // rule that a patient has no visits with another doctor when it is accepted.
  if (waiting) {
    throw new AppError(
      viewer.role === "patient"
        ? "Booking is paused while your doctor request waits for an answer. Withdraw the request in Settings to book now."
        : "This patient is waiting for a doctor to accept them, so booking is paused.",
      409,
    );
  }
  if (viewer.role === "patient" && preferred && data.doctorId !== preferred) {
    throw new AppError("You can only book with your own doctor. To see another doctor, change your doctor in Settings.", 403);
  }

  const anyDoctor = data.doctorId === "any";
  const doctors = await User.find({
    role: "doctor",
    clinicId: viewer.clinicId,
    ...(anyDoctor ? {} : { _id: data.doctorId }),
  })
    .select("name schedule")
    .lean<BookableDoctor[]>();
  if (!doctors.length) throw new AppError(anyDoctor ? "This clinic has no doctors yet." : "Doctor not found at this clinic", 404);

  const working = doctors.filter((d) => isBookableSlot(clinic, data.date, data.timeSlot, { schedule: d.schedule }));
  if (!working.length) {
    throw new AppError("That time is not open for booking. Please pick a free slot.", 422);
  }
  const candidates = anyDoctor ? await leastBusyFirst(working, data.date, data.timeSlot) : working;

  // Never blocks a booking: with no trained model, the risk stays empty.
  const assessment = await predictNoShow(data.patientId, dateOnly(data.date), new Date(), data.timeSlot).catch((err) => {
    console.error("[appointments] no-show prediction failed", err);
    return null;
  });

  let appointment;
  let doctorName = "";
  for (const doctor of candidates) {
    try {
      doctorName = doctor.name;
      appointment = await Appointment.create({
        patientId: data.patientId,
        clinicId: data.clinicId,
        doctorId: doctor._id,
        date: dateOnly(data.date),
        timeSlot: data.timeSlot,
        reason: data.reason,
        // A doctor booking is confirmed straight away; a patient's waits
        // for the doctor.
        status: viewer.role === "doctor" ? "confirmed" : "pending",
        noShowRisk: assessment?.score,
      });
      break;
    } catch (err) {
      const dup = err as { code?: number; keyPattern?: Record<string, unknown> };
      if (dup.code !== 11000) throw err;
      if (!dup.keyPattern?.doctorId) throw new AppError("This patient already has an appointment on that day.", 409);
      // This doctor was booked a moment ago. With "any", try the next free one.
    }
  }
  if (!appointment) throw new AppError("That slot was just taken. Please pick another time.", 409);

  const saved = appointment.toObject() as AppointmentLike;
  runInBackground("appointment-booked", () => afterBooking(saved, Boolean(assessment?.highRisk)));
  // The name matters with "any": only the server knows which doctor was free.
  return { appointment, doctorName };
}

// ─── status changes ──────────────────────────────────────────────────

/** Which status can follow which. Closed appointments never change. */
const NEXT_STATUS: Record<AppointmentStatus, AppointmentStatus[]> = {
  pending: ["confirmed", "cancelled"],
  confirmed: ["completed", "no-show", "cancelled"],
  cancelled: [],
  completed: [],
  "no-show": [],
};

/** How a status change closes the notifications about the visit. */
const CLOSED_AS: Partial<Record<AppointmentStatus, string>> = {
  confirmed: "CONFIRM",
  cancelled: "CANCEL",
  completed: "COMPLETE",
  "no-show": "NO_SHOW",
};

/**
 * The one way an appointment's status changes: dashboard, WhatsApp
 * buttons and the chat all come through here. The caller has already
 * checked that the actor may touch this appointment (see
 * changeStatusAsDoctor and cancelAsPatient). `actor` says who did it and
 * from where, for the "Confirmed in the app" line on notifications.
 */
export async function changeAppointmentStatus(
  id: string,
  next: AppointmentStatus,
  actorRole: "patient" | "doctor" | "system",
  actor: { userId?: string; via?: Channel } = {},
) {
  await connectDB();

  const current = await Appointment.findById(id).lean<AppointmentLike>();
  if (!current) throw new AppError("Appointment not found", 404);

  if (!NEXT_STATUS[current.status].includes(next)) {
    throw new AppError(`This appointment is ${current.status} and cannot be marked ${next}.`, 409);
  }

  const now = Date.now();
  if ((next === "completed" || next === "no-show") && toYmd(current.date) > lagosToday()) {
    throw new AppError("You can only close an appointment on or after its day.", 409);
  }
  if (next === "confirmed" && current.startsAt.getTime() < now) {
    throw new AppError("This appointment time has already passed.", 409);
  }
  if (actorRole === "patient" && current.startsAt.getTime() <= now) {
    throw new AppError("This appointment has already started.", 409);
  }

  // Conditional on the status we just read: if someone else changed it
  // in between, this matches nothing instead of overwriting their change.
  const updated = await Appointment.findOneAndUpdate(
    { _id: id, status: current.status },
    { $set: { status: next } },
    { returnDocument: "after" },
  ).lean<AppointmentLike>();
  if (!updated) throw new AppError("This appointment was just changed. Refresh and try again.", 409);

  // Buttons about the old status stop working, in the app and on
  // WhatsApp, before the response: a refresh shows them closed.
  await closeNotifications(updated._id, {
    action: CLOSED_AS[next] ?? "UNAVAILABLE",
    via: actor.via ?? (actorRole === "system" ? "system" : "app"),
    actorId: actor.userId,
    actorRole,
  });

  runInBackground("appointment-status", () => afterStatusChange(updated, current.status));
  return updated;
}

/**
 * A doctor changing one of their own visits. The visit must be theirs, at
 * their clinic, and the patient must still be at that clinic.
 */
export async function changeStatusAsDoctor(
  appointmentId: string,
  doctor: { userId: string; clinicId?: string | null },
  next: AppointmentStatus,
  via: Channel = "app",
) {
  await connectDB();
  const appointment = doctor.clinicId
    ? await Appointment.findOne({ _id: appointmentId, doctorId: doctor.userId, clinicId: doctor.clinicId })
        .select("patientId")
        .lean<{ patientId: unknown }>()
    : null;
  if (!appointment) throw new AppError("Appointment not found", 404);
  if (!(await isPatientAtClinic(appointment.patientId, doctor.clinicId ?? undefined))) {
    throw new AppError("This patient has moved to another clinic.", 403);
  }
  return changeAppointmentStatus(appointmentId, next, "doctor", { userId: doctor.userId, via });
}

/** A patient cancelling one of their own visits. */
export async function cancelAsPatient(appointmentId: string, patientId: string, via: Channel = "app") {
  await connectDB();
  // Matched on patientId: a patient can only cancel their own booking.
  if (!(await Appointment.exists({ _id: appointmentId, patientId }))) {
    throw new AppError("Appointment not found", 404);
  }
  return changeAppointmentStatus(appointmentId, "cancelled", "patient", { userId: patientId, via });
}
