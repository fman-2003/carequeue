import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import Clinic from "@/lib/models/Clinic";
import DoctorRequest from "@/lib/models/DoctorRequest";
import User from "@/lib/models/User";
import { getWaitlist } from "@/lib/services/waitlist.service";
import { getFreeSlots, MAX_DAYS_AHEAD } from "@/lib/utils/generateSlots";
import { describeHours, type ClinicHours, type DoctorSchedule } from "@/lib/utils/schedule";
import { addDays, lagosToday } from "@/lib/utils/time";
import { defineTool, ToolError, ymd } from "../tool";
import { nameOf, shortDay, startTime, ymdOf } from "../format";
import { readRecord, recordPart } from "./records";

const PATIENT = ["patient"] as const;
/** Days one search may cover, and the most slots it returns. */
const SEARCH_DAYS = 14;
const MAX_SLOTS = 24;
/** Per doctor per day, so one busy doctor does not fill the whole list. */
const MAX_PER_DOCTOR_DAY = 4;
const NO_CLINIC = "The patient has not chosen a clinic yet. They can choose one in Settings.";

type ClinicRow = ClinicHours & { name: string; isActive: boolean };
type DoctorRow = { _id: mongoose.Types.ObjectId; name: string; schedule?: DoctorSchedule | null };

export const findFreeSlots = defineTool({
  name: "find_free_slots",
  description:
    "Find free appointment slots at the patient's own clinic. Call this whenever the patient wants to book or asks when a doctor is free. " +
    "Returns slots with refs like S14; to suggest a slot, write its ref in double square brackets, e.g. [[S14]].",
  roles: PATIENT,
  input: z.object({
    from: ymd.describe("First day to search, YYYY-MM-DD"),
    to: ymd.optional().describe("Last day to search, YYYY-MM-DD. At most 14 days after `from`. Leave out for one week."),
    part_of_day: z.enum(["morning", "afternoon", "any"]).optional().describe("Morning is before 12:00"),
  }),
  async run(input, { user, refs }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();

    const today = lagosToday();
    const lastBookable = addDays(today, MAX_DAYS_AHEAD);
    const from = input.from < today ? today : input.from;
    const to = [input.to ?? addDays(from, 6), addDays(from, SEARCH_DAYS - 1), lastBookable].sort()[0];
    if (from > lastBookable) throw new ToolError(`Bookings open at most ${MAX_DAYS_AHEAD} days ahead, up to ${lastBookable}.`);
    if (to < from) throw new ToolError("The last day is before the first day.");

    const [clinic, doctors, paused] = await Promise.all([
      Clinic.findById(user.clinicId).select("name openingTime closingTime slotDurationMinutes workingDays isActive").lean<ClinicRow>(),
      User.find({ clinicId: user.clinicId, role: "doctor" }).select("name schedule").sort({ name: 1 }).lean<DoctorRow[]>(),
      // A waiting request for a new doctor pauses booking.
      DoctorRequest.exists({ patientId: user.userId, status: "pending", expiresAt: { $gt: new Date() } }),
    ]);
    if (!clinic?.isActive) throw new ToolError("The patient's clinic is not taking bookings right now.");
    if (paused) {
      return "FREE SLOTS: none. Booking is paused while the patient's request for a new doctor waits for an answer. They can withdraw the request in Settings to book now.";
    }

    // A patient with a preferred doctor books only with that doctor.
    const preferred = doctors.find((d) => String(d._id) === user.preferredDoctorId);
    const listed = preferred ? [preferred] : doctors;
    const free = await getFreeSlots({
      clinic,
      doctors: listed.map((d) => ({ id: String(d._id), schedule: d.schedule ?? null })),
      from,
      to,
    });

    const wanted = (time: string) =>
      input.part_of_day === "morning" ? time < "12:00" : input.part_of_day === "afternoon" ? time >= "12:00" : true;

    const lines: string[] = [];
    let count = 0;
    for (let day = from; day <= to && count < MAX_SLOTS; day = addDays(day, 1)) {
      const dayLines: string[] = [];
      for (const doctor of listed) {
        const times = (free[String(doctor._id)]?.[day] ?? []).filter((t) => wanted(startTime(t)));
        const shown = times.slice(0, Math.min(MAX_PER_DOCTOR_DAY, MAX_SLOTS - count));
        if (!shown.length) continue;
        count += shown.length;
        const cells = shown.map((timeSlot) => `${refs.add("slot", { doctorId: doctor._id, date: day, timeSlot })} ${startTime(timeSlot)}`);
        dayLines.push(`  ${nameOf(doctor.name)}: ${cells.join(", ")}`);
      }
      if (dayLines.length) lines.push(`${shortDay(day)} (${day})`, ...dayLines);
    }

    const header = `FREE SLOTS at ${nameOf(clinic.name)}, ${from} to ${to}${preferred ? `, preferred doctor only (${nameOf(preferred.name)}, works ${describeHours(clinic, preferred.schedule)})` : ""}`;
    if (!lines.length) return `${header}: none. Offer other days, or the waitlist on the Waitlist page.`;
    return [header, ...lines, ...(count >= MAX_SLOTS ? ["(More slots exist; ask the patient to narrow the day or time.)"] : [])].join("\n");
  },
});

type BookingRow = {
  _id: mongoose.Types.ObjectId;
  date: Date;
  timeSlot: string;
  status: string;
  doctorId: { name: string } | null;
  clinicId: { name: string } | null;
};

export const getMyAppointments = defineTool({
  name: "get_my_appointments",
  description: "List the patient's own appointments, upcoming or past. Call this when they ask about their bookings or visits.",
  roles: PATIENT,
  input: z.object({ when: z.enum(["upcoming", "past"]) }),
  async run({ when }, { user, refs }) {
    await connectDB();
    const now = new Date();
    const rows = await Appointment.find({
      patientId: user.userId,
      startsAt: when === "upcoming" ? { $gte: now } : { $lt: now },
      ...(when === "upcoming" && { status: { $ne: "cancelled" } }),
    })
      .sort({ startsAt: when === "upcoming" ? 1 : -1 })
      .limit(10)
      .select("date timeSlot status doctorId clinicId")
      .populate("doctorId", "name")
      .populate("clinicId", "name")
      .lean<BookingRow[]>();
    if (!rows.length) return `${when.toUpperCase()} APPOINTMENTS: none.`;
    return [
      `${when.toUpperCase()} APPOINTMENTS (at most 10)`,
      ...rows.map(
        (a) =>
          `${refs.add("appointment", { id: a._id })} ${shortDay(ymdOf(a.date))} ${startTime(a.timeSlot)}, ${nameOf(a.doctorId?.name, "a doctor")}, ${nameOf(a.clinicId?.name, "a clinic")}, ${a.status}`,
      ),
    ].join("\n");
  },
});

type WaitRow = { status: string; place?: number | null; doctorId: { name?: string } | null; appointmentId: { startsAt?: Date } | null };

export const getMyWaitlist = defineTool({
  name: "get_my_waitlist",
  description: "List the patient's open waitlist entries and their place in each queue. Call this when they ask about the waitlist.",
  roles: PATIENT,
  input: z.object({}),
  async run(_input, { user }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    const entries = (await getWaitlist({ role: "patient", userId: user.userId, clinicId: user.clinicId })) as unknown as WaitRow[];
    if (!entries.length) return "WAITLIST: the patient is not on any waitlist.";
    return [
      "WAITLIST",
      ...entries.map(
        (e) =>
          `- for ${nameOf(e.doctorId?.name, "a doctor")}, current booking ${e.appointmentId?.startsAt ? shortDay(ymdOf(e.appointmentId.startsAt)) : "unknown"}, ${e.status}${e.place ? `, place ${e.place} in the queue` : ""}`,
      ),
    ].join("\n");
  },
});

export const getMyRecord = defineTool({
  name: "get_my_record",
  description:
    "Read part of the patient's own health record, to summarise it or answer a question about it. " +
    "Only works if the patient turned on 'Let Tunji read my health records' in Settings.",
  roles: PATIENT,
  input: z.object({ part: recordPart }),
  async run({ part }, ctx) {
    if (!ctx.user.aiConsent) {
      throw new ToolError("The patient has not let Tunji read their health records. They can turn this on in Settings, or open My Records themselves.");
    }
    ctx.touched.patientId = ctx.user.userId;
    return readRecord(ctx.user.userId, part, { withNotes: false });
  },
});

export const PATIENT_TOOLS = [findFreeSlots, getMyAppointments, getMyWaitlist, getMyRecord];
