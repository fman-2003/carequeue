import mongoose, { Schema, Document } from "mongoose";
import { LANGUAGES, type Language } from "@/lib/constants";

/** How many messages are kept and sent back to the model. */
export const CHAT_HISTORY_LIMIT = 12;
/** Messages one patient may send in a Lagos day. Caps the AI bill. */
export const CHAT_DAILY_LIMIT = 40;
const SESSION_TTL_MS = 24 * 60 * 60 * 1000;

export interface IChatMessage {
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
}

export interface ISlotRef {
  id: string; // short id the model writes, e.g. "S14"
  doctorId: mongoose.Types.ObjectId;
  date: string; // YYYY-MM-DD
  timeSlot: string;
}

export interface IChatContext {
  /** The patient context block sent to the model (date, bookings, free slots). */
  text: string;
  slots: ISlotRef[];
  /** clinic|preferred doctor|language: the context is rebuilt when this changes. */
  key: string;
  builtAt: Date;
}

/**
 * One patient's AI chat for one Lagos day. History lives here, on the
 * server, so the browser cannot rewrite earlier turns. `turns` counts the
 * day's messages for the daily cap. The TTL index deletes the document
 * 24 hours after its last message.
 */
export interface IChatSession extends Document {
  userId: mongoose.Types.ObjectId;
  day: string; // YYYY-MM-DD, Lagos
  clinicId: mongoose.Types.ObjectId;
  language: Language;
  turns: number;
  messages: IChatMessage[];
  slotSnapshot: IChatContext | null;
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

const ContextSchema = new Schema(
  {
    text: { type: String, required: true },
    slots: [
      {
        _id: false,
        id: { type: String, required: true },
        doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
        date: { type: String, required: true },
        timeSlot: { type: String, required: true },
      },
    ],
    key: { type: String, required: true },
    builtAt: { type: Date, required: true },
  },
  { _id: false },
);

const ChatSessionSchema = new Schema<IChatSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    day: { type: String, required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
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
    slotSnapshot: { type: ContextSchema, default: null },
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

export default (mongoose.models.ChatSession as mongoose.Model<IChatSession>) ||
  mongoose.model<IChatSession>("ChatSession", ChatSessionSchema);
