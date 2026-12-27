/** Characters that show nothing but can hide or reorder text: zero-width spaces and joiners, and direction marks. */
const INVISIBLE = /[\u200B-\u200F\u202A-\u202E\u2060-\u2064\u2066-\u2069\uFEFF]/g;

/**
 * One line of text: invisible characters are dropped, line breaks and runs
 * of spaces become one space, and it is cut to `max` characters. Used for
 * names put into prompts and into WhatsApp messages, which refuse line
 * breaks inside a value.
 */
export function oneLine(text: string, max = 60): string {
  return cutText(text.replace(INVISIBLE, "").replace(/\s+/g, " ").trim(), max);
}

/**
 * The first `max` characters. An emoji is two JavaScript characters; a cut
 * between them would leave half of one, which some services refuse.
 */
export function cutText(text: string, max: number): string {
  return text.length <= max ? text : text.slice(0, max).replace(/[\uD800-\uDBFF]$/, "");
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
