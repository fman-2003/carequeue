import mongoose from "mongoose";
import type { IChatRef, RefKind } from "@/lib/models/ChatSession";

const PREFIX: Record<RefKind, string> = { slot: "S", patient: "P", appointment: "A" };

export type RefData = Omit<IChatRef, "ref" | "kind">;

/**
 * The short refs of one chat. A tool hands out "P3" instead of a patient's
 * id; a later tool call gives "P3" back and gets the id again. Refs that
 * are new this message are saved with the chat at the end of it.
 *
 * Asking for a ref of the wrong kind ("S2" where a patient is expected)
 * returns nothing, the same as an unknown ref.
 */
export class RefBook {
  private seq: number;
  private readonly all: IChatRef[];
  readonly added: IChatRef[] = [];

  constructor(saved: IChatRef[], seq: number) {
    this.all = [...saved];
    this.seq = seq;
  }

  get lastSeq() {
    return this.seq;
  }

  add(kind: RefKind, data: RefData): string {
    const ref = `${PREFIX[kind]}${++this.seq}`;
    const entry = { ref, kind, ...data };
    this.all.push(entry);
    this.added.push(entry);
    return ref;
  }

  get(ref: string, kind: RefKind): IChatRef | null {
    const wanted = ref.trim().toUpperCase();
    for (let i = this.all.length - 1; i >= 0; i--) {
      const entry = this.all[i];
      if (entry.ref === wanted) return entry.kind === kind ? entry : null;
    }
    return null;
  }

  /** The id behind a patient or appointment ref, as text, or null. */
  idOf(ref: string, kind: "patient" | "appointment"): string | null {
    const id = this.get(ref, kind)?.id;
    return id && mongoose.isObjectIdOrHexString(id) ? String(id) : null;
  }
}
