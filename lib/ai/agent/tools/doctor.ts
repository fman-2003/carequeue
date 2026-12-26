import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import { canDoctorSeePatient, logRecordAccess, visiblePatient } from "@/lib/auth/access";
import { getAnalytics, type DoctorAnalytics } from "@/lib/services/analytics.service";
import { addDays, lagosToday, slotTimes } from "@/lib/utils/time";
import { escapeRegex } from "@/lib/utils/text";
import { defineTool, range, ToolError, ymd } from "../tool";
import { percent, shortDay, shortName, startTime } from "../format";
import { readRecord, recordPart } from "./records";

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

export const DOCTOR_TOOLS = [getMySchedule, getMyStats, findMyPatient, getPatientRecord];
