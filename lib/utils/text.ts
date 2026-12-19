/**
 * One line of text: line breaks and runs of spaces become one space, and
 * it is cut to `max` characters. Used for names put into prompts and into
 * WhatsApp messages, which refuse line breaks inside a value.
 */
export function oneLine(text: string, max = 60): string {
  return text.replace(/\s+/g, " ").trim().slice(0, max);
}

/** Makes user input match literally inside a RegExp (no injected patterns). */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** A name without a leading "Dr" title, so text that adds the title never says "Dr. Dr.". */
export function withoutTitle(name: string): string {
  return name.replace(/^\s*dr\.?\s+/i, "").trim() || name.trim();
}

/** "Dr. Ada Bello", from "Ada Bello" or "Dr Ada Bello". With no name: the fallback. */
export function doctorTitle(name?: string | null, fallback = "your doctor"): string {
  return name?.trim() ? `Dr. ${withoutTitle(name)}` : fallback;
}
