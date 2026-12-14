import mongoose, { Schema } from "mongoose";
import { CATALOG, type Channel, type NotificationKind, type NotificationType } from "@/lib/notifications/catalog";

/**
 * One item on a person's Notifications page. Every WhatsApp message also
 * makes one of these, so people can use either the app or WhatsApp.
 *
 * Items with buttons are "open" until someone answers, the time runs out,
 * or the thing they are about changes (for example, the visit is
 * cancelled). Then they are "closed" with an outcome, and the buttons stop
 * working on both channels.
 */

export const REF_MODELS = ["Appointment", "Waitlist", "DoctorRequest"] as const;
export type RefModel = (typeof REF_MODELS)[number];

/** Delivery steps of a WhatsApp message, in order. A status never moves back. */
export const WHATSAPP_STATUSES = ["accepted", "sent", "delivered", "read", "failed"] as const;
export type WhatsAppStatus = (typeof WHATSAPP_STATUSES)[number];

export interface INotification {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  type: NotificationType;
  kind: NotificationKind;
  title: string;
  body: string;
  link: string;
  /** The record the item is about. Closing that record closes the item. */
  ref?: { model: RefModel; id: mongoose.Types.ObjectId } | null;
  actions: { id: string; label: string }[];
  /** Only items with buttons have a state. */
  state?: "open" | "closed" | null;
  outcome?: {
    action: string;
    actorId?: mongoose.Types.ObjectId | null;
    actorRole?: string | null;
    via: Channel;
    at: Date;
    reason?: string | null;
  } | null;
  /** The buttons stop working at this time. */
  expiresAt?: Date | null;
  /** Updates only: when the person saw it. */
  readAt?: Date | null;
  whatsapp?: { messageId?: string | null; status?: WhatsAppStatus | null; error?: string | null } | null;
  createdAt: Date;
  updatedAt: Date;
}

const NotificationSchema = new Schema<INotification>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: Object.keys(CATALOG), required: true },
    kind: { type: String, enum: ["action", "info"], required: true },
    title: { type: String, required: true, maxlength: 120 },
    body: { type: String, required: true, maxlength: 1024 },
    link: { type: String, required: true },
    ref: {
      type: new Schema(
        { model: { type: String, enum: REF_MODELS, required: true }, id: { type: Schema.Types.ObjectId, required: true } },
        { _id: false },
      ),
      default: null,
    },
    actions: {
      type: [new Schema({ id: { type: String, required: true }, label: { type: String, required: true } }, { _id: false })],
      default: [],
    },
    state: { type: String, enum: ["open", "closed"], default: null },
    outcome: {
      type: new Schema(
        {
          action: { type: String, required: true },
          actorId: { type: Schema.Types.ObjectId, default: null },
          actorRole: { type: String, default: null },
          via: { type: String, enum: ["app", "whatsapp", "system"], required: true },
          at: { type: Date, required: true },
          reason: { type: String, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
    expiresAt: { type: Date, default: null },
    readAt: { type: Date, default: null },
    whatsapp: {
      type: new Schema(
        {
          messageId: { type: String, default: null },
          status: { type: String, enum: WHATSAPP_STATUSES, default: null },
          error: { type: String, default: null },
        },
        { _id: false },
      ),
      default: null,
    },
  },
  { timestamps: true },
);

// A tab, newest first, read straight off the index.
NotificationSchema.index({ userId: 1, kind: 1, createdAt: -1 });
// The bell: open action items and unread updates.
NotificationSchema.index({ userId: 1, kind: 1, state: 1 });
NotificationSchema.index({ userId: 1, kind: 1, readAt: 1 });
// Closing every open item about one record.
NotificationSchema.index({ "ref.id": 1, state: 1 });
// Matching a WhatsApp reply or delivery status to its item. Sparse:
// app-only items have no WhatsApp part and stay out of the index.
NotificationSchema.index({ "whatsapp.messageId": 1 }, { sparse: true });
// Old items delete themselves after 180 days.
NotificationSchema.index({ createdAt: 1 }, { expireAfterSeconds: 180 * 24 * 60 * 60 });

export default (mongoose.models.Notification as mongoose.Model<INotification>) ||
  mongoose.model<INotification>("Notification", NotificationSchema);
