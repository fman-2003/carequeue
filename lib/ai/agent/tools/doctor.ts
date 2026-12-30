import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import Clinic from "@/lib/models/Clinic";
import DoctorRequest from "@/lib/models/DoctorRequest";
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";
import { DECLINE_REASON_KEYS, DOCTOR_DECLINE_REASONS, type DoctorDeclineReason } from "@/lib/constants";
import { canDoctorSeePatient, logRecordAccess, visiblePatient } from "@/lib/auth/access";
import { getAnalytics, type DoctorAnalytics } from "@/lib/services/analytics.service";
import { addDays, lagosToday, slotTimes } from "@/lib/utils/time";
import { escapeRegex } from "@/lib/utils/text";
import { buttonReady, defineTool, range, ToolError, ymd } from "../tool";
import { percent, shortDay, shortName, startTime, ymdOf } from "../format";
import { readRecord, recordPart } from "./records";
import { listFreeSlots, slotSearch, type ClinicRow, type DoctorRow } from "./slots";

const DOCTOR = ["doctor"] as const;
const NO_CLINIC = "This doctor is not linked to a clinic yet.";
const dayStart = (day: string) => slotTimes(day, "00:00 - 00:01").startsAt;

type ScheduleRow = {
  timeSlot: string;
  status: string;
  patientId: { _id: mongoose.Types.ObjectId; name: string; clinicId?: unknown } | null;
};

export const getMySchedule = defineTool({
  name: "get_my_schedule",
  description:
    "List the doctor's own appointments on one day, in time order, with patient refs like P3. " +
    "Call this when the doctor asks about their day, their queue or who is next.",
  roles: DOCTOR,
  input: z.object({ date: ymd.optional().describe("The day, YYYY-MM-DD. Leave out for today.") }),
  async run({ date }, { user, refs }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();
    const day = date ?? lagosToday();
    const rows = await Appointment.find({
      doctorId: user.userId,
      clinicId: user.clinicId,
      startsAt: { $gte: dayStart(day), $lt: dayStart(addDays(day, 1)) },
      status: { $ne: "cancelled" },
    })
      .sort({ startsAt: 1 })
      .limit(60)
      .select("timeSlot status patientId")
      .populate("patientId", "name clinicId")
      .lean<ScheduleRow[]>();
    if (!rows.length) return `SCHEDULE ${shortDay(day)} (${day}): no appointments.`;

    const viewer = { role: user.role, clinicId: user.clinicId };
    return [
      `SCHEDULE ${shortDay(day)} (${day}), ${rows.length} appointments`,
      ...rows.map((a) => {
        // A patient who moved to another clinic shows as "Transferred patient", with no ref.
        const patient = visiblePatient(a.patientId, viewer);
        const who =
          patient && "transferred" in patient
            ? "Transferred patient"
            : patient
              ? `${refs.add("patient", { id: a.patientId!._id })} ${shortName(a.patientId!.name)}`
              : "unknown patient";
        return `${startTime(a.timeSlot)} ${who}, ${a.status}`;
      }),
    ].join("\n");
  },
});

export const getMyStats = defineTool({
  name: "get_my_stats",
  description: "The doctor's own numbers for a period: bookings, completion, no-show and cancellation rates, slot use, and today's counts.",
  roles: DOCTOR,
  input: z.object({ range }),
  async run({ range }, { user }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    const stats = (await getAnalytics({ userId: user.userId, role: "doctor", clinicId: user.clinicId }, range)) as DoctorAnalytics;
    const k = stats.kpis;
    const both = (key: keyof typeof k, asPercent = true) =>
      asPercent ? `${percent(k[key].value)} (before: ${percent(k[key].previous)})` : `${k[key].value ?? 0} (before: ${k[key].previous ?? 0})`;
    return [
      `MY STATS, ${stats.range.from} to ${stats.range.to}, compared with the ${stats.range.days} days before`,
      `Bookings: ${both("bookings", false)}`,
      `Completion rate: ${both("completionRate")}. No-show rate: ${both("noShowRate")}. Cancellation rate: ${both("cancellationRate")}.`,
      `Slot use: ${both("slotUse")}`,
      `By status: ${stats.statusSplit.map((s) => `${s.status} ${s.count}`).join(", ")}`,
      `Today: ${stats.today.total} appointments (${stats.today.pending} waiting for confirmation, ${stats.today.confirmed} confirmed).`,
      `No-show risk of upcoming bookings: ${stats.risk.bands.map((b) => `${b.band} ${b.count}`).join(", ")}`,
    ].join("\n");
  },
});

export const findMyPatient = defineTool({
  name: "find_my_patient",
  description:
    "Find one of the doctor's patients by name. Returns up to 5 matches with refs like P3. " +
    "Call this before get_patient_record when the doctor names a patient.",
  roles: DOCTOR,
  input: z.object({ name: z.string().trim().min(2).max(60).describe("Part of the patient's name") }),
  freeText: ["name"],
  async run({ name }, { user, refs }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();
    // The same rule as canDoctorSeePatient: at this clinic, and this doctor or no doctor chosen.
    const matches = await User.find({
      role: "patient",
      clinicId: user.clinicId,
      preferredDoctorId: { $in: [user.userId, null] },
      name: new RegExp(escapeRegex(name), "i"),
    })
      .sort({ name: 1 })
      .limit(5)
      .select("name aiConsentAt")
      .lean<{ _id: mongoose.Types.ObjectId; name: string; aiConsentAt?: Date | null }[]>();
    if (!matches.length) return "PATIENTS: no match among this doctor's patients.";
    return [
      "PATIENTS",
      ...matches.map((p) => `${refs.add("patient", { id: p._id })} ${shortName(p.name)}${p.aiConsentAt ? "" : " (has not let Tunji read their records)"}`),
    ].join("\n");
  },
});

export const getPatientRecord = defineTool({
  name: "get_patient_record",
  description:
    "Read part of one patient's health record, to summarise it or answer the doctor's question. " +
    "Needs a patient ref from find_my_patient or get_my_schedule. Works only for the doctor's own patients who let Tunji read their records.",
  roles: DOCTOR,
  input: z.object({ patient: z.string().trim().max(12).describe("A patient ref, like P3"), part: recordPart }),
  readsRecords: true,
  async run({ patient, part }, ctx) {
    const { user } = ctx;
    const patientId = ctx.refs.idOf(patient, "patient");
    if (!patientId) throw new ToolError("Unknown patient ref. Look the patient up with find_my_patient first.");
    // Checked live on every call: the patient may have moved clinic or changed doctor since.
    if (!user.clinicId || !(await canDoctorSeePatient(user.userId, user.clinicId, patientId))) {
      throw new ToolError("Patient not found, or not one of this doctor's patients.");
    }
    const consented = await User.exists({ _id: patientId, aiConsentAt: { $ne: null } });
    if (!consented) {
      throw new ToolError("This patient has not let Tunji read their records. The doctor can open the chart in My Patients instead.");
    }
    // The patient sees this view in "Who viewed my records".
    logRecordAccess({ userId: user.userId, role: user.role, clinicId: user.clinicId }, patientId, part === "visits" ? "visits" : "profile");
    ctx.touched.patientId = patientId;
    return readRecord(patientId, part, { withNotes: true });
  },
});

type PendingRow = {
  _id: mongoose.Types.ObjectId;
  date: Date;
  timeSlot: string;
  patientId: { _id: mongoose.Types.ObjectId; name: string; clinicId?: unknown } | null;
};

/** The doctor's visit requests still waiting for a yes, soonest first. */
export const getPendingVisits = defineTool({
  name: "get_pending_visits",
  description:
    "List the doctor's upcoming visits that are still waiting to be confirmed, with refs like A7. " +
    "Call this when the doctor asks what needs confirming, then offer_confirm_visit for the ones they pick.",
  roles: DOCTOR,
  input: z.object({}),
  async run(_input, { user, refs }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();
    const rows = await Appointment.find({ doctorId: user.userId, clinicId: user.clinicId, status: "pending", startsAt: { $gt: new Date() } })
      .sort({ startsAt: 1 })
      .limit(15)
      .select("date timeSlot patientId")
      .populate("patientId", "name clinicId")
      .lean<PendingRow[]>();
    const viewer = { role: user.role, clinicId: user.clinicId };
    // Patients who moved to another clinic cannot be confirmed here, so they are left out.
    const shown = rows.filter((a) => {
      const patient = visiblePatient(a.patientId, viewer);
      return patient && !("transferred" in patient);
    });
    if (!shown.length) return "PENDING VISITS: none waiting to be confirmed.";
    return [
      "PENDING VISITS (at most 15)",
      ...shown.map((a) => `${refs.add("appointment", { id: a._id })} ${shortDay(ymdOf(a.date))} ${startTime(a.timeSlot)}, ${shortName(a.patientId!.name)}`),
    ].join("\n");
  },
});

export const offerConfirmVisit = defineTool({
  name: "offer_confirm_visit",
  description: "Offer a Confirm button for one pending visit (a ref like A7 from get_pending_visits). Call it once per visit the doctor wants to confirm.",
  roles: DOCTOR,
  input: z.object({ appointment: z.string().describe("The appointment ref, like A7") }),
  async run({ appointment }, { user, refs }) {
    const id = refs.idOf(appointment, "appointment");
    if (!id || !user.clinicId) throw new ToolError("Unknown appointment ref. Call get_pending_visits first.");
    await connectDB();
    const visit = await Appointment.findOne({ _id: id, doctorId: user.userId, clinicId: user.clinicId })
      .select("status startsAt patientId")
      .populate("patientId", "clinicId")
      .lean<{ status: string; startsAt: Date; patientId: { clinicId?: unknown } | null }>();
    if (!visit) throw new ToolError("Unknown appointment ref. Call get_pending_visits first.");
    if (visit.status !== "pending") throw new ToolError(`This visit is already ${visit.status}.`);
    if (visit.startsAt <= new Date()) throw new ToolError("This visit has already started, so it can no longer be confirmed.");
    if (String(visit.patientId?.clinicId) !== user.clinicId) throw new ToolError("This patient moved to another clinic.");
    return buttonReady(refs.add("action", { action: "confirm_visit", id: new mongoose.Types.ObjectId(id) }));
  },
});

type RequestRow = { _id: mongoose.Types.ObjectId; createdAt: Date; expiresAt: Date; patientId: { name: string } | null };

/** Patients asking this doctor to be their preferred doctor. */
export const getPatientRequests = defineTool({
  name: "get_patient_requests",
  description:
    "List patients waiting for this doctor to accept them as their preferred doctor, with refs like R4. " +
    "Call this when the doctor asks about new patient requests, then offer_answer_request for the ones they decide on.",
  roles: DOCTOR,
  input: z.object({}),
  async run(_input, { user, refs }) {
    await connectDB();
    const rows = await DoctorRequest.find({ doctorId: user.userId, status: "pending", expiresAt: { $gt: new Date() } })
      .sort({ createdAt: 1 })
      .limit(15)
      .select("createdAt expiresAt patientId")
      .populate("patientId", "name")
      .lean<RequestRow[]>();
    if (!rows.length) return "PATIENT REQUESTS: none waiting.";
    return [
      "PATIENT REQUESTS (at most 15)",
      ...rows.map(
        (r) => `${refs.add("request", { id: r._id })} ${shortName(r.patientId?.name ?? "")}, asked ${shortDay(ymdOf(r.createdAt))}, expires ${shortDay(ymdOf(r.expiresAt))}`,
      ),
    ].join("\n");
  },
});

const reasonList = DECLINE_REASON_KEYS.map((key) => `${key} (${DOCTOR_DECLINE_REASONS[key].short})`).join(", ");

export const offerAnswerRequest = defineTool({
  name: "offer_answer_request",
  description:
    "Offer an Accept or Decline button for one patient request (a ref like R4 from get_patient_requests). " +
    `Declining needs a reason the patient will read; ask the doctor if they did not give one. Reasons: ${reasonList}.`,
  roles: DOCTOR,
  input: z.object({
    request: z.string().describe("The request ref, like R4"),
    answer: z.enum(["accept", "decline"]),
    reason: z.enum(DECLINE_REASON_KEYS as [DoctorDeclineReason, ...DoctorDeclineReason[]]).optional().describe("Only when declining"),
  }),
  async run({ request, answer, reason }, { user, refs }) {
    const id = refs.idOf(request, "request");
    if (!id) throw new ToolError("Unknown request ref. Call get_patient_requests first.");
    if (answer === "decline" && !reason) throw new ToolError(`Ask the doctor which reason to give. Reasons: ${reasonList}.`);
    await connectDB();
    const found = await DoctorRequest.exists({ _id: id, doctorId: user.userId, status: "pending", expiresAt: { $gt: new Date() } });
    if (!found) throw new ToolError("This request was already answered, withdrawn or has expired.");
    // The button answers through the request's notification, like the Notifications page does.
    const open = await Notification.exists({ userId: user.userId, type: "doctor_request", "ref.id": id, state: "open" });
    if (!open) throw new ToolError("Answer this request on the Notifications page.");
    const action = answer === "accept" ? "accept_request" : "decline_request";
    return buttonReady(refs.add("action", { action, id: new mongoose.Types.ObjectId(id), ...(reason && answer === "decline" && { reason }) }));
  },
});

/** The doctor's own free slots, to book one for a patient of theirs. */
export const findSlotsForPatient = defineTool({
  name: "find_slots_for_patient",
  description:
    "Find the doctor's own free slots to book a visit for one of their patients (a ref like P3 from find_my_patient or get_my_schedule). " +
    "Returns slots with refs like S14; to offer a slot, write its ref in double square brackets, e.g. [[S14]]. A booking the doctor makes is confirmed at once.",
  roles: DOCTOR,
  input: z.object({ patient: z.string().describe("The patient ref, like P3"), ...slotSearch }),
  async run({ patient, ...search }, { user, refs }) {
    const patientId = refs.idOf(patient, "patient");
    if (!patientId) throw new ToolError("Unknown patient ref. Call find_my_patient first.");
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();
    const [person, clinic, me] = await Promise.all([
      User.findOne({ _id: patientId, role: "patient", clinicId: user.clinicId }).select("name preferredDoctorId").lean<{ name: string; preferredDoctorId?: unknown }>(),
      Clinic.findById(user.clinicId).select("name openingTime closingTime slotDurationMinutes workingDays isActive").lean<ClinicRow>(),
      User.findById(user.userId).select("name schedule").lean<DoctorRow>(),
    ]);
    // The same rule as booking: this doctor's own patients, or patients with no doctor chosen.
    if (!person) throw new ToolError("This patient is not at this doctor's clinic.");
    if (person.preferredDoctorId && String(person.preferredDoctorId) !== user.userId) {
      throw new ToolError("This patient has chosen another doctor, so only that doctor can book for them.");
    }
    if (!clinic?.isActive || !me) throw new ToolError("The clinic is not taking bookings right now.");

    const { from, to, lines } = await listFreeSlots(search, { clinic, doctors: [me], refs, patientId: new mongoose.Types.ObjectId(patientId) });
    const header = `FREE SLOTS with this doctor for ${shortName(person.name)}, ${from} to ${to}`;
    if (!lines.length) return `${header}: none.`;
    return [header, ...lines].join("\n");
  },
});

export const DOCTOR_TOOLS = [
  getMySchedule,
  getMyStats,
  findMyPatient,
  getPatientRecord,
  getPendingVisits,
  offerConfirmVisit,
  getPatientRequests,
  offerAnswerRequest,
  findSlotsForPatient,
];
