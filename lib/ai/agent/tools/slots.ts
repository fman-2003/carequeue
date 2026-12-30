import mongoose from "mongoose";
import { z } from "zod";
import { getFreeSlots, MAX_DAYS_AHEAD } from "@/lib/utils/generateSlots";
import type { ClinicHours, DoctorSchedule } from "@/lib/utils/schedule";
import { addDays, lagosToday } from "@/lib/utils/time";
import { ToolError, ymd } from "../tool";
import type { RefBook } from "../refs";
import { nameOf, shortDay, startTime } from "../format";

/** Days one search may cover, and the most slots it returns. */
const SEARCH_DAYS = 14;
const MAX_SLOTS = 24;
/** Per doctor per day, so one busy doctor does not fill the whole list. */
const MAX_PER_DOCTOR_DAY = 4;

export type ClinicRow = ClinicHours & { name: string; isActive: boolean };
export type DoctorRow = { _id: mongoose.Types.ObjectId; name: string; schedule?: DoctorSchedule | null };

/** The search inputs both booking tools take. */
export const slotSearch = {
  from: ymd.describe("First day to search, YYYY-MM-DD"),
  to: ymd.optional().describe("Last day to search, YYYY-MM-DD. At most 14 days after `from`. Leave out for one week."),
  part_of_day: z.enum(["morning", "afternoon", "any"]).optional().describe("Morning is before 12:00"),
};
type SlotSearch = { from: string; to?: string; part_of_day?: "morning" | "afternoon" | "any" };

/** The days to search: not in the past, at most 14 days, and inside the booking window. */
function searchDays(input: SlotSearch) {
  const today = lagosToday();
  const lastBookable = addDays(today, MAX_DAYS_AHEAD);
  const from = input.from < today ? today : input.from;
  const to = [input.to ?? addDays(from, 6), addDays(from, SEARCH_DAYS - 1), lastBookable].sort()[0];
  if (from > lastBookable) throw new ToolError(`Bookings open at most ${MAX_DAYS_AHEAD} days ahead, up to ${lastBookable}.`);
  if (to < from) throw new ToolError("The last day is before the first day.");
  return { from, to };
}

/**
 * Free slots of some doctors, as lines for the model, each with a slot ref
 * like S14 that becomes a Book button. `patientId` is set when a doctor
 * books for a patient, so the button books for that patient.
 */
export async function listFreeSlots(
  input: SlotSearch,
  { clinic, doctors, refs, patientId }: { clinic: ClinicRow; doctors: DoctorRow[]; refs: RefBook; patientId?: mongoose.Types.ObjectId },
) {
  const { from, to } = searchDays(input);
  const free = await getFreeSlots({
    clinic,
    doctors: doctors.map((d) => ({ id: String(d._id), schedule: d.schedule ?? null })),
    from,
    to,
  });
  const wanted = (time: string) =>
    input.part_of_day === "morning" ? time < "12:00" : input.part_of_day === "afternoon" ? time >= "12:00" : true;

  const lines: string[] = [];
  let count = 0;
  for (let day = from; day <= to && count < MAX_SLOTS; day = addDays(day, 1)) {
    const dayLines: string[] = [];
    for (const doctor of doctors) {
      const times = (free[String(doctor._id)]?.[day] ?? []).filter((t) => wanted(startTime(t)));
      const shown = times.slice(0, Math.min(MAX_PER_DOCTOR_DAY, MAX_SLOTS - count));
      if (!shown.length) continue;
      count += shown.length;
      const cells = shown.map((timeSlot) => `${refs.add("slot", { doctorId: doctor._id, date: day, timeSlot, patientId })} ${startTime(timeSlot)}`);
      dayLines.push(`  ${nameOf(doctor.name)}: ${cells.join(", ")}`);
    }
    if (dayLines.length) lines.push(`${shortDay(day)} (${day})`, ...dayLines);
  }
  if (count >= MAX_SLOTS) lines.push("(More slots exist; ask the user to narrow the day or time.)");
  return { from, to, lines };
}
