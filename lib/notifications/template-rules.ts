import { blanks, type CatalogEntry } from "@/lib/notifications/catalog";

/*
 * Meta's rules for template texts, in one place: the template script runs
 * them before creating templates, and the unit tests run them on every
 * catalog entry. No database or network here.
 */

/** Sample values Meta's reviewers see for each blank. */
export const SAMPLES: Record<string, string> = {
  name: "Ada",
  patient: "Ada Okafor",
  doctor: "Bello",
  clinic: "Lekki Family Clinic",
  day: "Thu, 10 Dec 2026",
  time: "09:30",
  place: "2",
  minutes: "45",
  days: "3",
  reason: "I have too many patients right now.",
};

/** Why Meta would refuse this text, or why it might. Mistakes stop the script; warnings do not. */
export function reviewTemplate(entry: CatalogEntry) {
  const mistakes: string[] = [];
  const warnings: string[] = [];
  const names = blanks(entry.body);

  if (/^\s*\{/.test(entry.body)) mistakes.push("starts with a blank");
  if (/\}\s*[.!?]?\s*$/.test(entry.body)) mistakes.push("ends with a blank");
  if (/\}[^A-Za-z0-9{}]*\{/.test(entry.body))
    mistakes.push("has two blanks with no words between them");
  if (entry.body.length > 1024) mistakes.push("body is over 1024 characters");
  if (entry.title.length > 60) mistakes.push("title is over 60 characters");
  for (const action of entry.actions ?? [])
    if (action.label.length > 25)
      mistakes.push(`button "${action.label}" is over 25 characters`);
  for (const name of names)
    if (!SAMPLES[name]) mistakes.push(`no sample value for {${name}}`);

  const words = entry.body
    .replace(/\{[a-z_]+\}/g, " ")
    .split(/\s+/)
    .filter(Boolean).length;
  if (words < names.length * 3)
    warnings.push("few words for its blanks: Meta may refuse it");
  return { mistakes, warnings };
}
