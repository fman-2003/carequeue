import { minutesToTime, parseTimeSlot, timeToMinutes, weekday } from "./time";

/**
 * Clinic and doctor hours. No database imports, so the browser can use
 * this file too (settings form, booking page).
 *
 * A doctor's hours sit on the clinic's slot grid: a doctor working 09:00
 * to 12:00 in a clinic with 30-minute slots from 08:00 has the clinic's
 * slots 09:00 - 09:30 ... 11:30 - 12:00. Slot strings stay the same, so
 * bookings, the waitlist and the double-booking index need no change.
 */

export interface ClinicHours {
  openingTime: string; // "08:00"
  closingTime: string; // "17:00"
  slotDurationMinutes: number; // 30
  workingDays?: number[]; // 0 = Sunday
}

/** A doctor's own days and hours. A doctor without one works the clinic's. */
export interface DoctorSchedule {
  workingDays: number[];
  startTime: string;
  endTime: string;
}

export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const DEFAULT_DAYS = [1, 2, 3, 4, 5];

/** Monday first, Sunday last. */
export const sortDays = (days: number[]) => [...days].sort((a, b) => ((a + 6) % 7) - ((b + 6) % 7));

/** Every slot of a clinic day: ["08:00 - 08:30", "08:30 - 09:00", ...] */
export function generateAllSlots({ openingTime, closingTime, slotDurationMinutes }: ClinicHours): string[] {
  const slots: string[] = [];
  const close = timeToMinutes(closingTime);
  for (let start = timeToMinutes(openingTime); start + slotDurationMinutes <= close; start += slotDurationMinutes) {
    slots.push(`${minutesToTime(start)} - ${minutesToTime(start + slotDurationMinutes)}`);
  }
  return slots;
}

export function isWorkingDay(ymd: string, workingDays: number[] = DEFAULT_DAYS): boolean {
  return workingDays.includes(weekday(ymd));
}

/** The clinic's slots inside a doctor's hours. */
export function doctorSlots(clinic: ClinicHours, schedule?: DoctorSchedule | null): string[] {
  const all = generateAllSlots(clinic);
  if (!schedule) return all;
  const from = timeToMinutes(schedule.startTime);
  const to = timeToMinutes(schedule.endTime);
  return all.filter((slot) => {
    const { start, end } = parseTimeSlot(slot);
    return start >= from && end <= to;
  });
}

/** True when the clinic is open that day and the doctor works it. */
export function doctorWorksOn(ymd: string, clinic: ClinicHours, schedule?: DoctorSchedule | null): boolean {
  if (!isWorkingDay(ymd, clinic.workingDays)) return false;
  return !schedule || schedule.workingDays.includes(weekday(ymd));
}

/** The times a doctor's hours can start or end at: the edges of the clinic's slots. */
export function gridTimes(clinic: ClinicHours): string[] {
  const slots = generateAllSlots(clinic);
  if (!slots.length) return [];
  return [...slots.map((slot) => slot.slice(0, 5)), slots[slots.length - 1].slice(-5)];
}

/** Why a doctor's hours cannot be saved, or null when they are fine. */
export function scheduleProblem(clinic: ClinicHours, schedule: DoctorSchedule): string | null {
  const clinicDays = clinic.workingDays ?? DEFAULT_DAYS;
  if (!schedule.workingDays.length) return "Pick at least one day.";
  if (schedule.workingDays.some((day) => !clinicDays.includes(day))) return "You can only pick days the clinic is open.";
  const times = gridTimes(clinic);
  if (!times.includes(schedule.startTime) || !times.includes(schedule.endTime)) {
    return "Start and end must be on the clinic's slot times.";
  }
  if (timeToMinutes(schedule.endTime) <= timeToMinutes(schedule.startTime)) return "The end time must be after the start time.";
  return null;
}

/** "Mon, Wed, Fri · 09:00 to 12:00". With no schedule, the clinic's days and hours. */
export function describeHours(clinic: ClinicHours, schedule?: DoctorSchedule | null): string {
  const days = sortDays(schedule?.workingDays ?? clinic.workingDays ?? DEFAULT_DAYS).map((day) => DAY_NAMES[day]);
  const times = gridTimes(clinic);
  const start = schedule?.startTime ?? clinic.openingTime;
  const end = schedule?.endTime ?? times[times.length - 1] ?? clinic.closingTime;
  return `${days.join(", ")} · ${start} to ${end}`;
}
