/**
 * Time helpers. CareQueue runs on Lagos time (WAT, UTC+1, no daylight
 * saving), whatever time zone the server or browser is in.
 *
 * Two kinds of date are stored on an appointment:
 *   - `date`: the calendar day, saved as UTC midnight of that day
 *     (what `new Date("2026-12-03")` gives). Used for "one booking a day"
 *     and for display.
 *   - `startsAt` / `endsAt`: the real moment the visit starts and ends.
 *     Used for sorting, "upcoming", analytics and double-booking checks.
 */

export const LAGOS_OFFSET_MINUTES = 60;
const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** "08:30" -> 510 */
export function timeToMinutes(time: string): number {
  const [h, m] = time.split(":").map(Number);
  return h * 60 + m;
}

/** 510 -> "08:30" */
export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60).toString().padStart(2, "0");
  const m = (minutes % 60).toString().padStart(2, "0");
  return `${h}:${m}`;
}

/** "08:00 - 08:30" -> { start: 480, end: 510 } */
export function parseTimeSlot(timeSlot: string): { start: number; end: number } {
  const [start, end] = timeSlot.split("-").map((part) => timeToMinutes(part.trim()));
  return { start, end };
}

/** "2026-12-03" -> Date at UTC midnight of that day. */
export function dateOnly(ymd: string): Date {
  return new Date(`${ymd}T00:00:00.000Z`);
}

/** Date (UTC midnight) -> "2026-12-03" */
export function toYmd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** The real start and end of a slot on a calendar day, in Lagos time. */
export function slotTimes(date: Date | string, timeSlot: string): { startsAt: Date; endsAt: Date } {
  const day = typeof date === "string" ? dateOnly(date.slice(0, 10)) : date;
  const { start, end } = parseTimeSlot(timeSlot);
  const base = day.getTime() - LAGOS_OFFSET_MINUTES * MINUTE;
  return {
    startsAt: new Date(base + start * MINUTE),
    endsAt: new Date(base + end * MINUTE),
  };
}

/** Today's calendar day in Lagos, as "YYYY-MM-DD". */
export function lagosToday(now = new Date()): string {
  return new Date(now.getTime() + LAGOS_OFFSET_MINUTES * MINUTE).toISOString().slice(0, 10);
}

/** Adds whole days to a "YYYY-MM-DD" string. */
export function addDays(ymd: string, days: number): string {
  return toYmd(new Date(dateOnly(ymd).getTime() + days * DAY));
}

/** Day of week (0 = Sunday) of a "YYYY-MM-DD" string. */
export function weekday(ymd: string): number {
  return dateOnly(ymd).getUTCDay();
}

/** A moment as "10 Dec, 10:42", in Lagos time. For calendar days use formatDay. */
export function formatMoment(date: Date | string): string {
  return new Date(date).toLocaleString("en-GB", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
    timeZone: "Africa/Lagos",
  });
}

/** "Thu, 03 Dec 2026". Read in UTC because `date` is a calendar day stored at UTC midnight. */
export function formatDay(date: Date | string): string {
  return new Date(date).toLocaleDateString("en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
    timeZone: "UTC",
  });
}
