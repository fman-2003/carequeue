import { connectDB } from "@/lib/db";
import Notification, { type INotification } from "@/lib/models/Notification";
import User from "@/lib/models/User";
import { AppError } from "@/lib/security/errors";
import { closeNotification, outcomeLine } from "@/lib/services/notification.service";
import { cancelAsPatient, changeStatusAsDoctor } from "@/lib/services/appointment.service";
import { expireOffer, respondToWaitlist } from "@/lib/services/waitlist.service";
import { expireDoctorRequests, respondToDoctorRequest } from "@/lib/services/doctor-request.service";
import { runInBackground } from "@/lib/utils/background";
import { formatMoment } from "@/lib/utils/time";
import type { AnswerableType, Channel, NotificationType } from "@/lib/notifications/catalog";

/**
 * The one way a notification's button is answered, from the app or from
 * WhatsApp. It checks the item, runs the same service the dashboard uses,
 * then the item is closed. The updates underneath are atomic, so when
 * both channels answer at the same moment one wins and the other hears
 * "Already handled".
 */

type Answer = {
  user: { _id: string; role: string; clinicId: string | null };
  refId: string;
  action: string;
  via: Channel;
  reason?: string | null;
};

const cancelVisit = async ({ user, refId, via }: Answer) => {
  await cancelAsPatient(refId, user._id, via);
  return "Your visit is cancelled.";
};

/** What each button does, by notification type. */
// Every type with buttons must be listed: leaving one out is a type error, not a broken button.
const HANDLERS: Record<AnswerableType, (answer: Answer) => Promise<string>> = {
  appointment_request: async ({ user, refId, action, via }) => {
    const next = action === "CONFIRM" ? "confirmed" : "cancelled";
    await changeStatusAsDoctor(refId, { userId: user._id, clinicId: user.clinicId }, next, via);
    return next === "confirmed" ? "Visit confirmed. The patient has been told." : "Visit cancelled. The patient has been told.";
  },
  appointment_booked: cancelVisit,
  appointment_confirmed: cancelVisit,
  high_risk_check_in: cancelVisit,
  visit_reminder: cancelVisit,
  waitlist_offer: async ({ user, refId, action, via }) =>
    (await respondToWaitlist(refId, user._id, action as "ACCEPT" | "DECLINE", via)).message,
  doctor_request: async ({ user, refId, action, via, reason }) =>
    (await respondToDoctorRequest(refId, user._id, action as "ACCEPT" | "DECLINE", { via, reason })).message,
};

/** Errors meaning the record is gone or changed: the item's buttons are stale. */
const STALE = new Set([403, 404, 409, 410]);

export async function respondToNotification(
  userId: string,
  notificationId: string,
  action: string,
  { via, reason }: { via: Channel; reason?: string | null },
): Promise<{ message: string }> {
  await connectDB();

  // Both matched on the caller: nobody can answer someone else's item.
  const [item, found] = await Promise.all([
    Notification.findOne({ _id: notificationId, userId }).lean<INotification>(),
    User.findById(userId).select("role clinicId").lean<{ role: string; clinicId?: unknown }>(),
  ]);
  if (!item || !found) throw new AppError("Notification not found", 404);

  if (item.state !== "open") {
    const done = item.outcome
      ? outcomeLine({ ...item.outcome, actorId: item.outcome.actorId ? String(item.outcome.actorId) : null }, userId)
      : "closed";
    throw new AppError(`Already handled. ${done}.`, 409);
  }
  if (!item.actions.some((a) => a.id === action)) throw new AppError("That answer is not available here.", 400);

  if (item.expiresAt && item.expiresAt <= new Date()) {
    await closeNotification(item._id, { action: "EXPIRE", via: "system" });
    // Hand the slot to the next patient now, not at the next sweep.
    if (item.type === "waitlist_offer" && item.ref) {
      const offerId = String(item.ref.id);
      runInBackground("offer-expired", () => expireOffer(offerId));
    }
    if (item.type === "doctor_request") runInBackground("request-expired", () => expireDoctorRequests());
    const what = item.type === "waitlist_offer" ? "This offer" : item.type === "doctor_request" ? "This request" : "This";
    throw new AppError(`${what} ended at ${formatMoment(item.expiresAt)}.`, 410);
  }

  // Types without buttons have no handler: the lookup reads them as undefined.
  const handler = (HANDLERS as Partial<Record<NotificationType, (answer: Answer) => Promise<string>>>)[item.type];
  if (!handler || !item.ref) throw new AppError("This notification has nothing to answer.", 400);

  const user = { _id: userId, role: found.role, clinicId: found.clinicId ? String(found.clinicId) : null };
  try {
    const message = await handler({ user, refId: String(item.ref.id), action, via, reason });
    // The services close every item about the record. This covers the
    // item itself if a service did not (it only changes an open item).
    await closeNotification(item._id, { action, via, actorId: userId, actorRole: user.role });
    return { message };
  } catch (err) {
    if (err instanceof AppError && STALE.has(err.status)) {
      await closeNotification(item._id, { action: "UNAVAILABLE", via: "system" });
    }
    throw err;
  }
}
