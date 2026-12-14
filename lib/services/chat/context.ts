import mongoose from "mongoose";
import Appointment from "@/lib/models/Appointment";
import Clinic from "@/lib/models/Clinic";
import User from "@/lib/models/User";
import type { IChatContext, ISlotRef } from "@/lib/models/ChatSession";
import { ACTIVE_STATUSES, type Language } from "@/lib/constants";
import { getFreeSlots } from "@/lib/utils/generateSlots";
import { DAY_NAMES, describeHours, type DoctorSchedule } from "@/lib/utils/schedule";
import { addDays, formatDay, lagosToday } from "@/lib/utils/time";
import { oneLine } from "@/lib/utils/text";
import { AppError } from "@/lib/security/errors";

/** Days of free slots the model sees, today included. */
const DAYS = 14;
/** Upper bound on listed slots, so a big clinic cannot blow up the prompt. */
const MAX_SLOTS = 800;
const LANGUAGE_NAMES: Record<Language, string> = { en: "English", yo: "Yoruba" };

type ClinicRow = {
  name: string;
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  workingDays?: number[];
  isActive: boolean;
};
type BookingRow = { date: Date; timeSlot: string; status: string; doctorId: { name: string } | null };

type Patient = {
  _id: mongoose.Types.ObjectId;
  name: string;
  clinicId?: mongoose.Types.ObjectId | null;
  preferredDoctorId?: mongoose.Types.ObjectId | null;
  /** A request for a new doctor is waiting, so booking is paused. */
  requestPending?: boolean;
};
type DoctorRow = { _id: mongoose.Types.ObjectId; name: string; schedule?: DoctorSchedule | null };

/** The context is rebuilt when any of these change. */
export const contextKey = (patient: Patient, language: Language) =>
  `${patient.clinicId}|${patient.preferredDoctorId ?? ""}|${patient.requestPending ? "paused" : ""}|${language}`;

/** "Thu 03 Dec" (the day is a calendar day, so it is read in UTC). */
const shortDay = (ymd: string) => formatDay(ymd).replace(",", "").slice(0, -5);
const startTime = (timeSlot: string) => timeSlot.slice(0, 5);
// Names come from profiles people edit. oneLine keeps each to one short
// line, so a name cannot fake a new line of the prompt ("FREE SLOTS: ...").

/**
 * Builds the per-patient part of the prompt: today's date, the patient's
 * own bookings and every free slot, one line per doctor per day, each slot
 * with a short id ("S14 08:30"). About 3 tokens a slot, against about 45
 * for the old pretty-printed JSON.
 */
export async function buildChatContext(patient: Patient, language: Language, now = new Date()): Promise<IChatContext> {
  const clinicId = patient.clinicId;
  if (!clinicId) throw new AppError("Choose your clinic in Settings first, then I can find slots for you.", 403);

  const [clinic, doctors, bookings] = await Promise.all([
    Clinic.findById(clinicId).select("name openingTime closingTime slotDurationMinutes workingDays isActive").lean<ClinicRow>(),
    User.find({ clinicId, role: "doctor" }).select("name schedule").sort({ name: 1 }).lean<DoctorRow[]>(),
    Appointment.find({ patientId: patient._id, status: { $in: ACTIVE_STATUSES }, startsAt: { $gte: now } })
      .sort({ startsAt: 1 })
      .limit(5)
      .select("date timeSlot status doctorId")
      .populate("doctorId", "name")
      .lean<BookingRow[]>(),
  ]);
  if (!clinic?.isActive) throw new AppError("Your clinic is not taking bookings right now.", 409);

  // A patient with a preferred doctor books only with that doctor.
  const preferred = doctors.find((d) => String(d._id) === String(patient.preferredDoctorId));
  const listed = preferred ? [preferred] : doctors;

  const today = lagosToday(now);
  // While a doctor request waits, booking is paused: there is nothing to offer.
  const free = patient.requestPending
    ? {}
    : await getFreeSlots({
        clinic,
        doctors: listed.map((d) => ({ id: String(d._id), schedule: d.schedule ?? null })),
        from: today,
        to: addDays(today, DAYS - 1),
        now: now.getTime(),
      });

  // Day by day, doctor by doctor, so a cap cuts off the far days, not a doctor.
  const slots: ISlotRef[] = [];
  const lines: string[] = [];
  let cutAt: string | null = null;
  for (let i = 0; i < DAYS && !cutAt; i++) {
    const day = addDays(today, i);
    const dayLines: string[] = [];
    for (const doctor of listed) {
      const times = free[String(doctor._id)]?.[day] ?? [];
      if (!times.length) continue;
      if (slots.length + times.length > MAX_SLOTS) {
        cutAt = day;
        break;
      }
      const cells = times.map((timeSlot) => {
        const id = `S${slots.length + 1}`;
        slots.push({ id, doctorId: doctor._id, date: day, timeSlot });
        return `${id} ${startTime(timeSlot)}`;
      });
      dayLines.push(`  ${oneLine(doctor.name)}: ${cells.join(" ")}`);
    }
    if (dayLines.length && !cutAt) lines.push(`${shortDay(day)}`, ...dayLines);
  }

  const lagosNow = new Intl.DateTimeFormat("en-GB", {
    timeZone: "Africa/Lagos",
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(now);

  const text = [
    "PATIENT CONTEXT",
    `TODAY: ${lagosNow} (${today}), Lagos time`,
    `REPLY LANGUAGE: ${LANGUAGE_NAMES[language]}`,
    `PATIENT FIRST NAME: ${oneLine(patient.name).split(" ")[0]}`,
    `CLINIC: ${oneLine(clinic.name)}, open ${(clinic.workingDays ?? [1, 2, 3, 4, 5]).map((d) => DAY_NAMES[d]).join(" ")}, ${clinic.openingTime} to ${clinic.closingTime}, ${clinic.slotDurationMinutes}-minute slots`,
    `PREFERRED DOCTOR: ${
      preferred
        ? `${oneLine(preferred.name)}, works ${describeHours(clinic, preferred.schedule)} (FREE SLOTS lists only this doctor)`
        : "none (the patient may book with any doctor below)"
    }`,
    `ACTIVE BOOKINGS: ${
      bookings.length
        ? bookings.map((b) => `${shortDay(b.date.toISOString().slice(0, 10))} ${startTime(b.timeSlot)} with ${oneLine(b.doctorId?.name ?? "a doctor")} (${b.status})`).join("; ")
        : "none"
    }`,
    "",
    `FREE SLOTS (next ${DAYS} days)`,
    ...(patient.requestPending
      ? ["none: booking is paused while the patient's request for a new doctor waits for an answer. They can withdraw the request in Settings to book now."]
      : lines.length
        ? lines
        : ["none: nothing is free in this period. Suggest the waitlist on the Waitlist page."]),
    ...(cutAt ? [`(The list stops before ${shortDay(cutAt)}. Later days have slots too: ask the patient to use the Book page for those.)`] : []),
  ].join("\n");

  return { text, slots, key: contextKey(patient, language), builtAt: now };
}
