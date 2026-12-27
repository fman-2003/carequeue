import mongoose, { Schema, Document } from "mongoose";
import { ACTION_KINDS, LANGUAGES, ROLES, type ActionKind, type Language, type UserRole } from "@/lib/constants";

/** How many messages are kept and sent back to the model. */
export const CHAT_HISTORY_LIMIT = 12;
/** Messages one user may send in a Lagos day. Caps the AI bill. */
export const CHAT_DAILY_LIMIT = 40;
/** Tokens one user may spend in a Lagos day (input + output + cache writes). */
export const CHAT_DAILY_TOKENS = 300_000;
/** Short refs kept per chat. Older ones drop off; Tunji then looks again. */
export const CHAT_REF_LIMIT = 200;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface IChatMessage {
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

export const REF_KINDS = ["slot", "patient", "appointment", "request", "invite", "action"] as const;
export type RefKind = (typeof REF_KINDS)[number];

/**
 * A short ref like "S14" or "P3" that stands for a real record. The model
 * only ever sees the ref; the server turns it back into the id, and checks
 * access again each time. So no database id reaches the model.
 */
export interface IChatRef {
  ref: string;
  kind: RefKind;
  /** The record's id: a patient, appointment, doctor request or invite code. For an action: what it acts on. */
  id?: mongoose.Types.ObjectId;
  /** Slots only. */
  doctorId?: mongoose.Types.ObjectId;
  date?: string; // YYYY-MM-DD
  timeSlot?: string;
  /** Slots a doctor finds for one of their patients. */
  patientId?: mongoose.Types.ObjectId;
  /** Actions only: what the button does, and a decline reason. */
  action?: ActionKind;
  reason?: string;
}

/**
 * One user's Tunji chat for one Lagos day. History lives here, on the
 * server, so the browser cannot rewrite earlier turns. `turns` and `usage`
 * count the day's messages and tokens for the daily caps. The TTL index
 * deletes the document 24 hours after its last message.
 */
export interface IChatSession extends Document {
  userId: mongoose.Types.ObjectId;
  day: string; // YYYY-MM-DD, Lagos
  role: UserRole;
  clinicId: mongoose.Types.ObjectId | null;
  language: Language;
  turns: number;
  messages: IChatMessage[];
  refs: IChatRef[];
  /** The number of the last ref handed out. */
  refSeq: number;
  /** When doctors were last alerted about a possible emergency in this chat. */
  alertedAt: Date | null;
  /** Set while a reply is being written: one message at a time per user. Ends by itself if a server dies mid-reply. */
  busyUntil: Date | null;
  usage: {
    inputTokens: number;
    outputTokens: number;
    cacheReadTokens: number;
    cacheWriteTokens: number;
  };
  expiresAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

const ChatSessionSchema = new Schema<IChatSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, required: true },
    role: { type: String, enum: ROLES, required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", default: null },
    language: { type: String, enum: LANGUAGES, default: "en" },
    turns: { type: Number, default: 0 },
    messages: [
      {
        _id: false,
        role: { type: String, enum: ["user", "assistant"], required: true },
        content: { type: String, required: true, maxlength: 8000 },
        createdAt: { type: Date, default: Date.now },
      },
    ],
    refs: [
      {
        _id: false,
        ref: { type: String, required: true },
        kind: { type: String, enum: REF_KINDS, required: true },
        id: { type: Schema.Types.ObjectId },
        doctorId: { type: Schema.Types.ObjectId, ref: "User" },
        date: { type: String },
        timeSlot: { type: String },
        patientId: { type: Schema.Types.ObjectId, ref: "User" },
        action: { type: String, enum: ACTION_KINDS },
        reason: { type: String, maxlength: 40 },
      },
    ],
    refSeq: { type: Number, default: 0 },
    alertedAt: { type: Date, default: null },
    busyUntil: { type: Date, default: null },
    usage: {
      inputTokens: { type: Number, default: 0 },
      outputTokens: { type: Number, default: 0 },
      cacheReadTokens: { type: Number, default: 0 },
      cacheWriteTokens: { type: Number, default: 0 },
    },
    expiresAt: { type: Date, default: () => new Date(Date.now() + SESSION_TTL_MS) },
  },
  { timestamps: true },
);

ChatSessionSchema.index({ userId: 1, day: 1 }, { unique: true });
ChatSessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const chatSessionTtl = () => new Date(Date.now() + SESSION_TTL_MS);

const ChatSession = (mongoose.models.ChatSession as mongoose.Model<IChatSession>) ||
  mongoose.model<IChatSession>("ChatSession", ChatSessionSchema);
export default ChatSession;

/**
 * Forgets what a user's chats said (messages and refs) but keeps the
 * day's counts, so "New chat" cannot reset the daily caps. Used by New
 * chat and when a patient withdraws AI consent.
 */
export const forgetChats = (userId: string | mongoose.Types.ObjectId) =>
  ChatSession.updateMany({ userId }, { $set: { messages: [], refs: [] } });
