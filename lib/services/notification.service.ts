import { connectDB, type Id } from "@/lib/db";
import Notification, { WHATSAPP_STATUSES, type INotification, type RefModel, type WhatsAppStatus } from "@/lib/models/Notification";
import {
  blanks,
  describeOutcome,
  entryOf,
  fill,
  templateName,
  type Channel,
  type NotificationKind,
  type NotificationType,
  type Outcome,
} from "@/lib/notifications/catalog";
import { sendTemplate } from "@/lib/notifications/whatsapp";
import { withoutTitle } from "@/lib/utils/text";
import { formatMoment } from "@/lib/utils/time";

/**
 * Notifications: one store for the app's Notifications page and for
 * WhatsApp. This file only saves, sends, lists and closes items. Acting on
 * a button lives in notification-actions.ts, so the booking and waitlist
 * services can use this file without importing each other in a circle.
 */

/** A person to notify, as `.select(NOTIFY_FIELDS).lean<Contact>()` returns them. */
export type Contact = { _id: Id; name: string; phone?: string | null; whatsappOptOut?: boolean };
export type Recipient = Pick<Contact, "_id" | "phone" | "whatsappOptOut"> | null | undefined;

/** The user fields a notification needs, for `.select()`. */
export const NOTIFY_FIELDS = "name phone whatsappOptOut";

/** "Ada Okafor" -> "Ada" */
export const firstName = (name?: string | null) => name?.trim().split(/\s+/)[0] || "there";

/** How an item was closed. `actorId` is who did it, for "You ..." on their own items. */
export type CloseOutcome = {
  action: string;
  via: Channel;
  actorId?: unknown;
  actorRole?: string | null;
  reason?: string | null;
};

/**
 * Saves the app item, then sends the same text on WhatsApp when the
 * person has a phone and has not replied STOP. Each button's payload is
 * "<notification id>:<action>", so a tap names exactly this item.
 * Never throws: a notification must not fail the action that caused it.
 */
export async function notifyUser(
  user: Recipient,
  type: NotificationType,
  values: Record<string, string>,
  options: { ref?: { model: RefModel; id: Id }; expiresAt?: Date | null } = {},
) {
  if (!user?._id) return null;
  const entry = entryOf(type);
  // The texts say "Dr. {doctor}": a name typed as "Dr. Ada" must not read "Dr. Dr. Ada".
  if (values.doctor) values = { ...values, doctor: withoutTitle(values.doctor) };
  try {
    await connectDB();
    const actions = [...(entry.actions ?? [])];
    const notification = await Notification.create({
      userId: user._id,
      type,
      kind: entry.kind,
      title: entry.title,
      body: fill(entry.body, values),
      link: entry.link,
      ref: options.ref ?? null,
      actions,
      state: actions.length ? "open" : null,
      expiresAt: options.expiresAt ?? null,
    });

    if (entry.whatsapp && user.phone && !user.whatsappOptOut) {
      const params = Object.fromEntries(blanks(entry.body).map((key) => [key, values[key] ?? ""]));
      const payloads = actions.map((action) => `${notification._id}:${action.id}`);
      const sent = await sendTemplate(user.phone, templateName(type), params, payloads);
      if (!sent.skipped) {
        await Notification.updateOne(
          { _id: notification._id },
          { $set: { whatsapp: { messageId: sent.messageId, status: sent.messageId ? "accepted" : "failed", error: sent.error } } },
        );
      }
    }
    return notification;
  } catch (err) {
    console.error(`[notify] ${type} failed`, err);
    return null;
  }
}

/** Closes every open item about these records (a visit, an offer, a request). Never throws. */
/**
 * Which items a close may change: open ones, and ones closed as "no longer
 * available". That outcome is only a stand-in: when the app and WhatsApp
 * answer at once, the loser can close the item before the winner does,
 * and the winner's real answer must still show.
 */
const closable = (outcome: CloseOutcome) =>
  outcome.action === "UNAVAILABLE"
    ? { state: "open" as const }
    : { $or: [{ state: "open" as const }, { "outcome.action": "UNAVAILABLE" }] };

export async function closeNotifications(refIds: unknown, outcome: CloseOutcome) {
  const ids = (Array.isArray(refIds) ? refIds : [refIds]).filter(Boolean);
  if (!ids.length) return;
  try {
    await connectDB();
    await Notification.updateMany(
      { "ref.id": { $in: ids }, ...closable(outcome) },
      { $set: { state: "closed", outcome: { ...outcome, actorId: outcome.actorId ?? null, at: new Date() } } },
    );
  } catch (err) {
    console.error("[notify] close failed", err);
  }
}

/** Closes one item (see closable: a real outcome is never overwritten). Never throws. */
export async function closeNotification(id: Id, outcome: CloseOutcome) {
  try {
    await connectDB();
    await Notification.updateOne(
      { _id: id, ...closable(outcome) },
      { $set: { state: "closed", outcome: { ...outcome, actorId: outcome.actorId ?? null, at: new Date() } } },
    );
  } catch (err) {
    console.error("[notify] close failed", err);
  }
}

/** "You accepted on WhatsApp · 10 Dec, 10:42" */
export function outcomeLine(outcome: Outcome, viewerId: string) {
  return `${describeOutcome(outcome, viewerId)} · ${formatMoment(outcome.at)}`;
}

/** An item as the page shows it: open or not, and what happened to it. */
function present(item: INotification, viewerId: string, now: Date) {
  const timedOut = item.state === "open" && item.expiresAt != null && item.expiresAt <= now;
  let outcome: string | null = null;
  if (item.state === "closed" && item.outcome) {
    outcome = outcomeLine({ ...item.outcome, actorId: item.outcome.actorId ? String(item.outcome.actorId) : null }, viewerId);
  } else if (timedOut) {
    outcome = `Ended · ${formatMoment(item.expiresAt!)}`;
  }
  return {
    _id: String(item._id),
    type: item.type,
    kind: item.kind,
    title: item.title,
    body: item.body,
    link: item.link,
    ref: item.ref ? { model: item.ref.model, id: String(item.ref.id) } : null,
    actions: item.actions,
    open: item.state === "open" && !timedOut,
    expiresAt: item.expiresAt ?? null,
    outcome,
    read: item.kind === "action" || item.readAt != null,
    whatsapp: item.whatsapp?.status ?? null,
    createdAt: item.createdAt,
  };
}

export type NotificationView = ReturnType<typeof present>;

/** The bell: open items that still need an answer, and unread updates. */
export async function notificationCounts(userId: string) {
  await connectDB();
  const now = new Date();
  const [open, unread] = await Promise.all([
    Notification.countDocuments({ userId, kind: "action", state: "open", $or: [{ expiresAt: null }, { expiresAt: { $gt: now } }] }),
    Notification.countDocuments({ userId, kind: "info", readAt: null }),
  ]);
  return { open, unread };
}

const PAGE_SIZE = 20;

/** One page of a tab, newest first. */
export async function listNotifications(userId: string, kind: NotificationKind, page: number) {
  await connectDB();
  const now = new Date();
  const filter = { userId, kind };
  const [total, rows, counts] = await Promise.all([
    Notification.countDocuments(filter),
    Notification.find(filter)
      .sort({ createdAt: -1, _id: -1 })
      .skip((page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean<INotification[]>(),
    notificationCounts(userId),
  ]);
  return {
    items: rows.map((row) => present(row, userId, now)),
    page,
    totalPages: Math.max(1, Math.ceil(total / PAGE_SIZE)),
    counts,
    // The page counts down from this, so a wrong clock on the phone does not matter.
    serverNow: now.toISOString(),
  };
}

/** Marks every update as read (opening the Updates tab). */
export async function markUpdatesRead(userId: string) {
  await connectDB();
  const result = await Notification.updateMany({ userId, kind: "info", readAt: null }, { $set: { readAt: new Date() } });
  return result.modifiedCount;
}

const RANK: Record<WhatsAppStatus, number> = { accepted: 0, sent: 1, delivered: 2, read: 3, failed: 4 };

/**
 * True only for our own statuses. Not `status in RANK`: that is also true
 * for names every object inherits, like "constructor" or "toString".
 */
const isWhatsAppStatus = (status: string): status is WhatsAppStatus => (WHATSAPP_STATUSES as readonly string[]).includes(status);

/** A delivery update from WhatsApp. A status only moves forward (sent, delivered, read). */
export async function recordWhatsAppStatus(messageId: string, status: string, error?: string | null) {
  if (!isWhatsAppStatus(status)) return; // "played", "deleted": not tracked
  const next = status;
  const earlier = WHATSAPP_STATUSES.filter((s) => RANK[s] < RANK[next]);
  await connectDB();
  await Notification.updateOne(
    { "whatsapp.messageId": messageId, "whatsapp.status": { $in: [...earlier, null] } },
    { $set: { "whatsapp.status": next, ...(error && { "whatsapp.error": error.slice(0, 300) }) } },
  );
}
