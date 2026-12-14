import mongoose, { Schema } from "mongoose";

/**
 * WhatsApp message ids already handled. Meta can send the same event more
 * than once (it retries for days when it gets no answer), so each id is
 * saved before acting on it: a second insert of the same id fails, and
 * that copy is skipped. Rows delete themselves after 7 days, the length
 * of Meta's retry window.
 */
export interface IInboundMessage {
  _id: string;
  createdAt: Date;
}

const InboundMessageSchema = new Schema<IInboundMessage>(
  {
    _id: { type: String, required: true },
    createdAt: { type: Date, default: Date.now, expires: 7 * 24 * 60 * 60 },
  },
  { versionKey: false },
);

export default (mongoose.models.InboundMessage as mongoose.Model<IInboundMessage>) ||
  mongoose.model<IInboundMessage>("InboundMessage", InboundMessageSchema);
