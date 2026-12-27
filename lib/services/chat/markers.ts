/**
 * The model marks each slot it suggests with its id, like "08:30 [[S14]]",
 * and each action it offers like "[[X5]]". This filter takes the reply
 * piece by piece as it streams, removes the markers from the text the
 * user sees, and collects the ids so the server can turn them into
 * buttons (Book, Join waitlist, Confirm...).
 *
 * A marker can be split across two pieces ("[[S1" then "4]]"), so text
 * that might be the start of one is held back until it is complete.
 */
const ID = /^[SX]\d+$/; // any "S<number>" or "X<number>"; ids the server does not know are dropped later
const MAX_MARKER = 14; // longer than any real id, e.g. "[[S123456]]"
const SPACES_AT_END = /[ \t]+$/;
/** Spaces and a lone "[" at the end, which may come just before an id. */
const TAIL = /[ \t]*\[?$/;

export function createMarkerFilter() {
  const ids: string[] = [];
  let pending = "";

  function drain(final: boolean): string {
    let out = "";
    for (;;) {
      const start = pending.indexOf("[[");
      if (start === -1) {
        // Hold back trailing spaces and a lone "[": they may come just before an id.
        const hold = final ? "" : (pending.match(TAIL)?.[0] ?? "");
        out += pending.slice(0, pending.length - hold.length);
        pending = hold;
        return out;
      }

      const end = pending.indexOf("]]", start + 2);
      if (end === -1) {
        if (!final && pending.length - start < MAX_MARKER) {
          // An id may still be arriving: show the text before it, minus the spaces.
          const before = pending.slice(0, start);
          const text = before.replace(SPACES_AT_END, "");
          out += text;
          pending = pending.slice(text.length);
          return out;
        }
        // Too long to be an id, or the reply ended: show it as written.
        out += pending.slice(0, start + 2);
        pending = pending.slice(start + 2);
        continue;
      }

      const id = pending.slice(start + 2, end).trim();
      if (ID.test(id)) {
        if (!ids.includes(id)) ids.push(id);
        out += pending.slice(0, start).replace(SPACES_AT_END, ""); // no stray space before a hidden id
      } else {
        out += pending.slice(0, end + 2); // not ours: show it as written
      }
      pending = pending.slice(end + 2);
    }
  }

  return {
    ids,
    /** Feed the next piece of the reply; returns the text that is safe to show. */
    push: (piece: string) => {
      pending += piece;
      return drain(false);
    },
    /** Call once at the end; returns whatever was still held back. */
    end: () => drain(true),
  };
}
