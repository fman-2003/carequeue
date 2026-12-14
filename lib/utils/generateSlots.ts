import Appointment from "@/lib/models/Appointment";
import { connectDB } from "@/lib/db";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { addDays, lagosToday, slotTimes } from "./time";
import {
  doctorSlots,
  doctorWorksOn,
  generateAllSlots,
  isWorkingDay,
  type ClinicHours,
  type DoctorSchedule,
} from "./schedule";

export { generateAllSlots, isWorkingDay, type ClinicHours, type DoctorSchedule };

/** A doctor for slot look-ups. Without a schedule, the clinic's days and hours. */
export type SlotDoctor = { id: string; schedule?: DoctorSchedule | null };

/** How far ahead a booking can be made. */
export const MAX_DAYS_AHEAD = 60;
/** Slots starting sooner than this are no longer offered. */
const MIN_NOTICE_MS = 15 * 60 * 1000;

const dayStart = (ymd: string) => slotTimes(ymd, "00:00 - 00:01").startsAt;

/**
 * True when a slot could be booked right now, before checking whether
 * someone already has it: a day the clinic is open and the doctor works,
 * a real slot inside the doctor's hours, in the future and not too far ahead.
 */
export function isBookableSlot(
  clinic: ClinicHours,
  ymd: string,
  timeSlot: string,
  { now = Date.now(), schedule }: { now?: number; schedule?: DoctorSchedule | null } = {},
) {
  if (!doctorWorksOn(ymd, clinic, schedule)) return false;
  if (!doctorSlots(clinic, schedule).includes(timeSlot)) return false;
  if (ymd > addDays(lagosToday(new Date(now)), MAX_DAYS_AHEAD)) return false;
  return slotTimes(ymd, timeSlot).startsAt.getTime() > now + MIN_NOTICE_MS;
}

/**
 * Free slots for several doctors over a range of days, with ONE query.
 * A slot is taken by any pending or confirmed booking (the same rule the
 * booking itself and the unique index use), and slots that have already
 * started are left out. Each doctor only gets slots inside their own hours.
 * Returns { doctorId: { "YYYY-MM-DD": ["08:00 - 08:30", ...] } }.
 */
export async function getFreeSlots({
  clinic,
  doctors,
  from,
  to,
  now = Date.now(),
}: {
  clinic: ClinicHours;
  doctors: SlotDoctor[];
  from: string;
  to: string;
  now?: number;
}): Promise<Record<string, Record<string, string[]>>> {
  await connectDB();

  const booked = await Appointment.find({
    doctorId: { $in: doctors.map((d) => d.id) },
    status: { $in: ACTIVE_STATUSES },
    startsAt: { $gte: dayStart(from), $lt: dayStart(addDays(to, 1)) },
  })
    .select("doctorId startsAt")
    .lean<{ doctorId: unknown; startsAt: Date }[]>();

  const taken = new Set(booked.map((b) => `${b.doctorId}|${b.startsAt.getTime()}`));
  const result: Record<string, Record<string, string[]>> = {};

  for (const doctor of doctors) {
    const daySlots = doctorSlots(clinic, doctor.schedule);
    result[doctor.id] = {};
    for (let day = from; day <= to; day = addDays(day, 1)) {
      if (!doctorWorksOn(day, clinic, doctor.schedule)) continue;
      const free = daySlots.filter((slot) => {
        const start = slotTimes(day, slot).startsAt.getTime();
        return start > now + MIN_NOTICE_MS && !taken.has(`${doctor.id}|${start}`);
      });
      if (free.length) result[doctor.id][day] = free;
    }
  }
  return result;
}

/** Per day, the slots where at least one of the doctors is free. */
function anyDoctorFree(free: Record<string, Record<string, string[]>>): Record<string, string[]> {
  const byDay: Record<string, Set<string>> = {};
  for (const days of Object.values(free)) {
    for (const [day, slots] of Object.entries(days)) {
      byDay[day] ??= new Set();
      for (const slot of slots) byDay[day].add(slot);
    }
  }
  // Slot strings are zero-padded, so text order is time order.
  return Object.fromEntries(Object.entries(byDay).map(([day, slots]) => [day, [...slots].sort()]));
}

/**
 * The booking calendar: how many slots are still free on each day from
 * `from`, never past the booking limit. One query. With several doctors
 * ("any available doctor"), a slot counts when one of them is free.
 * Returns [{ date, open, off, free }]: `open` is false on days the clinic
 * is shut, `off` is true when it is open but none of the doctors work.
 */
export async function getDaySummary({
  clinic,
  doctors,
  from,
  days,
  now = Date.now(),
}: {
  clinic: ClinicHours;
  doctors: SlotDoctor[];
  from: string;
  days: number;
  now?: number;
}) {
  const today = lagosToday(new Date(now));
  const lastBookable = addDays(today, MAX_DAYS_AHEAD);
  const start = from < today ? today : from;
  const end = [addDays(start, days - 1), lastBookable].sort()[0];
  if (start > end) return { days: [], lastBookable };

  const free = anyDoctorFree(await getFreeSlots({ clinic, doctors, from: start, to: end, now }));
  const summary = [];
  for (let date = start; date <= end; date = addDays(date, 1)) {
    const open = isWorkingDay(date, clinic.workingDays);
    const working = doctors.some((d) => doctorWorksOn(date, clinic, d.schedule));
    summary.push({ date, open, off: open && !working, free: free[date]?.length ?? 0 });
  }
  return { days: summary, lastBookable };
}

/**
 * One day, every slot the doctors work, with a flag for free ones. Used by
 * the booking form. With several doctors, a slot is free when one of them is.
 */
export async function getAvailableSlots({ clinic, doctors, date }: { clinic: ClinicHours; doctors: SlotDoctor[]; date: string }) {
  const free = new Set(anyDoctorFree(await getFreeSlots({ clinic, doctors, from: date, to: date }))[date] ?? []);
  const worked = new Set(
    doctors.filter((d) => doctorWorksOn(date, clinic, d.schedule)).flatMap((d) => doctorSlots(clinic, d.schedule)),
  );
  return generateAllSlots(clinic)
    .filter((timeSlot) => worked.has(timeSlot))
    .map((timeSlot) => ({ timeSlot, available: free.has(timeSlot) }));
}
