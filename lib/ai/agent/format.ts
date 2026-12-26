import { formatDay } from "@/lib/utils/time";
import { oneLine } from "@/lib/utils/text";

/**
 * Small text helpers for tool results. Tool results are short lines of
 * text, not JSON: fewer tokens, and easy for the model to read back.
 * Every name goes through oneLine, so a name cannot add a fake line.
 */

/** "Thu 03 Dec" (a calendar day, read in UTC). */
export const shortDay = (ymd: string) => formatDay(ymd).replace(",", "").slice(0, -5);

/** The day part of a stored date. */
export const ymdOf = (date: Date | string) => new Date(date).toISOString().slice(0, 10);

export const startTime = (timeSlot: string) => timeSlot.slice(0, 5);

/** A person's name, kept to one short line. */
export const nameOf = (name?: string | null, fallback = "unknown") => (name?.trim() ? oneLine(name, 40) : fallback);

/** "Ade B.": enough for a doctor to tell patients apart, without the full name. */
export function shortName(name?: string | null) {
  const parts = nameOf(name, "Patient").split(" ");
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0]}.` : parts[0];
}

/** "62%" from 0.62; "n/a" when there is no figure. */
export const percent = (value: number | null | undefined) => (value == null ? "n/a" : `${Math.round(value * 100)}%`);

/** A list of words, or "none". */
export const listOf = (items?: (string | null | undefined)[] | null) => {
  const clean = (items ?? []).filter(Boolean).map((item) => oneLine(String(item), 80));
  return clean.length ? clean.join(", ") : "none";
};

/** Age in whole years on today's date, from a date of birth. */
export function ageOf(dateOfBirth?: Date | string | null, now = new Date()) {
  if (!dateOfBirth) return null;
  const born = new Date(dateOfBirth);
  let age = now.getUTCFullYear() - born.getUTCFullYear();
  const beforeBirthday =
    now.getUTCMonth() < born.getUTCMonth() || (now.getUTCMonth() === born.getUTCMonth() && now.getUTCDate() < born.getUTCDate());
  if (beforeBirthday) age--;
  return age >= 0 ? age : null;
}

/** A long free-text field (a note), cut short and kept on one line. */
export const note = (text?: string | null, max = 400) => (text?.trim() ? oneLine(text, max) : "none");
