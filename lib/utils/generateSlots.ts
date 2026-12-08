import Appointment from "@/lib/models/Appointment";
import { connectDB } from "@/lib/db";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { minutesToTime } from "./helper";
import { addDays, lagosToday, slotTimes, timeToMinutes, weekday } from "./time";

export interface ClinicHours {
  openingTime: string; // "08:00"
  closingTime: string; // "17:00"
  slotDurationMinutes: number; // 30
  workingDays?: number[]; // 0 = Sunday
}

/** How far ahead a booking can be made. */
export const MAX_DAYS_AHEAD = 60;
/** Slots starting sooner than this are no longer offered. */
const MIN_NOTICE_MS = 15 * 60 * 1000;

/** Every slot of a clinic day: ["08:00 - 08:30", "08:30 - 09:00", ...] */
export function generateAllSlots({ openingTime, closingTime, slotDurationMinutes }: ClinicHours): string[] {
  const slots: string[] = [];
  const close = timeToMinutes(closingTime);
  for (let start = timeToMinutes(openingTime); start + slotDurationMinutes <= close; start += slotDurationMinutes) {
    slots.push(`${minutesToTime(start)} - ${minutesToTime(start + slotDurationMinutes)}`);
  }
  return slots;
}

export function isWorkingDay(ymd: string, workingDays: number[] = [1, 2, 3, 4, 5]): boolean {
  return workingDays.includes(weekday(ymd));
}

/**
 * True when a slot could be booked right now, before checking whether
 * someone already has it: a working day, a real slot of this clinic, in
 * the future and not too far ahead.
 */
export function isBookableSlot(clinic: ClinicHours, ymd: string, timeSlot: string, now = Date.now()) {
  if (!isWorkingDay(ymd, clinic.workingDays)) return false;
  if (!generateAllSlots(clinic).includes(timeSlot)) return false;
  if (ymd > addDays(lagosToday(new Date(now)), MAX_DAYS_AHEAD)) return false;
  return slotTimes(ymd, timeSlot).startsAt.getTime() > now + MIN_NOTICE_MS;
}

/**
 * Free slots for several doctors over a range of days, with ONE query.
 * A slot is taken by any pending or confirmed booking (the same rule the
 * booking itself and the unique index use), and slots that have already
 * started are left out.
 * Returns { doctorId: { "YYYY-MM-DD": ["08:00 - 08:30", ...] } }.
 */
export async function getFreeSlots({
  clinic,
  doctorIds,
  from,
  to,
  now = Date.now(),
}: {
  clinic: ClinicHours;
  doctorIds: string[];
  from: string;
  to: string;
  now?: number;
}): Promise<Record<string, Record<string, string[]>>> {
  await connectDB();

  const booked = await Appointment.find({
    doctorId: { $in: doctorIds },
    status: { $in: ACTIVE_STATUSES },
    startsAt: { $gte: slotTimes(from, "00:00 - 00:01").startsAt, $lt: slotTimes(addDays(to, 1), "00:00 - 00:01").startsAt },
  })
    .select("doctorId startsAt")
    .lean<{ doctorId: unknown; startsAt: Date }[]>();

  const taken = new Set(booked.map((b) => `${b.doctorId}|${b.startsAt.getTime()}`));
  const daySlots = generateAllSlots(clinic);
  const result: Record<string, Record<string, string[]>> = {};

  for (const doctorId of doctorIds) {
    result[doctorId] = {};
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (!isWorkingDay(day, clinic.workingDays)) continue;
      const free = daySlots.filter((slot) => {
        const start = slotTimes(day, slot).startsAt.getTime();
        return start > now + MIN_NOTICE_MS && !taken.has(`${doctorId}|${start}`);
      });
      if (free.length) result[doctorId][day] = free;
    }
  }
  return result;
}

/**
 * The booking calendar: for one doctor, how many slots are still free on
 * each day from `from`, never past the booking limit. One query.
 * Returns [{ date, open, free }]; `open` is false on days the clinic is shut.
 */
export async function getDaySummary({
  clinic,
  doctorId,
  from,
  days,
  now = Date.now(),
}: {
  clinic: ClinicHours;
  doctorId: string;
  from: string;
  days: number;
  now?: number;
}) {
  const today = lagosToday(new Date(now));
  const lastBookable = addDays(today, MAX_DAYS_AHEAD);
  const start = from < today ? today : from;
  const end = [addDays(start, days - 1), lastBookable].sort()[0];
  if (start > end) return { days: [], lastBookable };

  const free = (await getFreeSlots({ clinic, doctorIds: [doctorId], from: start, to: end, now }))[doctorId];
  const summary = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    summary.push({ date, open: isWorkingDay(date, clinic.workingDays), free: free[date]?.length ?? 0 });
  }
  return { days: summary, lastBookable };
}

/** One doctor, one day, every slot with a flag. Used by the booking form. */
export async function getAvailableSlots({ clinic, doctorId, date }: { clinic: ClinicHours; doctorId: string; date: string }) {
  const free = new Set((await getFreeSlots({ clinic, doctorIds: [doctorId], from: date, to: date }))[doctorId][date] ?? []);
  return generateAllSlots(clinic).map((timeSlot) => ({ timeSlot, available: free.has(timeSlot) }));
}
