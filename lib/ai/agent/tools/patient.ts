import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import Clinic from "@/lib/models/Clinic";
import DoctorRequest from "@/lib/models/DoctorRequest";
import User from "@/lib/models/User";
import Waitlist from "@/lib/models/Waitlist";
import { getWaitlist } from "@/lib/services/waitlist.service";
import { describeHours } from "@/lib/utils/schedule";
import { buttonReady, defineTool, ToolError } from "../tool";
import { nameOf, shortDay, startTime, ymdOf } from "../format";
import { readRecord, recordPart } from "./records";
import { listFreeSlots, slotSearch, type ClinicRow, type DoctorRow } from "./slots";

const PATIENT = ["patient"] as const;
const NO_CLINIC = "The patient has not chosen a clinic yet. They can choose one in Settings.";
/** Waitlist entries that still hold a place. */
const OPEN_WAITLIST = ["waiting", "notified"];

export const findFreeSlots = defineTool({
  name: "find_free_slots",
  description:
    "Find free appointment slots at the patient's own clinic. Call this whenever the patient wants to book or asks when a doctor is free. " +
    "Returns slots with refs like S14; to suggest a slot, write its ref in double square brackets, e.g. [[S14]].",
  roles: PATIENT,
  input: z.object(slotSearch),
  async run(input, { user, refs }) {
    if (!user.clinicId) throw new ToolError(NO_CLINIC);
    await connectDB();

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
    const { from, to, lines } = await listFreeSlots(input, { clinic, doctors: preferred ? [preferred] : doctors, refs });
    const header = `FREE SLOTS at ${nameOf(clinic.name)}, ${from} to ${to}${preferred ? `, preferred doctor only (${nameOf(preferred.name)}, works ${describeHours(clinic, preferred.schedule)})` : ""}`;
    if (!lines.length) return `${header}: none. Offer other days, or the waitlist on the Waitlist page.`;
    return [header, ...lines].join("\n");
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
    const waiting = new Set(
      (await Waitlist.find({ appointmentId: { $in: rows.map((a) => a._id) }, status: { $in: OPEN_WAITLIST } }).select("appointmentId").lean())
        .map((w) => String(w.appointmentId)),
    );
    return [
      `${when.toUpperCase()} APPOINTMENTS (at most 10)`,
      ...rows.map(
        (a) =>
          `${refs.add("appointment", { id: a._id })} ${shortDay(ymdOf(a.date))} ${startTime(a.timeSlot)}, ${nameOf(a.doctorId?.name, "a doctor")}, ${nameOf(a.clinicId?.name, "a clinic")}, ${a.status}${waiting.has(String(a._id)) ? ", on the waitlist" : ""}`,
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
  readsRecords: true,
  async run({ part }, ctx) {
    if (!ctx.user.aiConsent) {
      throw new ToolError("The patient has not let Tunji read their health records. They can turn this on in Settings, or open My Records themselves.");
    }
    ctx.touched.patientId = ctx.user.userId;
    return readRecord(ctx.user.userId, part, { withNotes: false });
  },
});

/**
 * Offers a Join waitlist button for one of the patient's bookings. It
 * checks the booking now, so Tunji never shows a button that cannot work;
 * the waitlist route checks it all again when the patient taps.
 */
export const offerJoinWaitlist = defineTool({
  name: "offer_join_waitlist",
  description:
    "Offer a Join waitlist button for one of the patient's confirmed upcoming visits (a ref like A3 from get_my_appointments). " +
    "Call it only after the patient chose which visit to use. Joining asks for an earlier slot with the same doctor.",
  roles: PATIENT,
  input: z.object({ appointment: z.string().describe("The appointment ref, like A3") }),
  async run({ appointment }, { user, refs }) {
    const id = refs.idOf(appointment, "appointment");
    if (!id) throw new ToolError("Unknown appointment ref. Call get_my_appointments first.");
    await connectDB();
    const booking = await Appointment.findOne({ _id: id, patientId: user.userId }).select("status startsAt").lean<{ status: string; startsAt: Date }>();
    if (!booking) throw new ToolError("Unknown appointment ref. Call get_my_appointments first.");
    if (booking.status !== "confirmed") throw new ToolError("Only confirmed visits can join the waitlist. This one is " + booking.status + ".");
    if (booking.startsAt <= new Date()) throw new ToolError("This visit has already started.");
    if (await Waitlist.exists({ appointmentId: id, status: { $in: OPEN_WAITLIST } })) {
      throw new ToolError("This visit is already on the waitlist.");
    }
    return buttonReady(refs.add("action", { action: "join_waitlist", id: new mongoose.Types.ObjectId(id) }));
  },
});

export const PATIENT_TOOLS = [findFreeSlots, getMyAppointments, getMyWaitlist, getMyRecord, offerJoinWaitlist];
