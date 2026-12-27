import { connectDB } from "@/lib/db";
import Appointment from "@/lib/models/Appointment";
import { notifyUser } from "@/lib/services/notification.service";
import { loadParties, type AppointmentLike } from "@/lib/services/appointment-events";
import { addDays, dateOnly, lagosToday } from "@/lib/utils/time";

/** Visits sent at once: WhatsApp calls run side by side, but not hundreds at a time. */
const BATCH = 10;
/** Stop before the route's 60 second limit; what is left is logged. */
const TIME_BUDGET_MS = 45_000;

/**
 * The evening-before reminder: every confirmed visit on tomorrow's Lagos
 * date gets one app item and, if the patient has WhatsApp, one message
 * with a Cancel button.
 *
 * Each visit is claimed first (reminderSent false -> true in one atomic
 * update). Vercel may run a job twice; the second run finds nothing left
 * to claim, so no one gets two reminders. A visit claimed but not sent
 * (the server died) is not retried: one missed reminder is better than a
 * flood of repeats.
 */
export async function sendVisitReminders(now = new Date()) {
  await connectDB();
  const started = Date.now();
  const day = dateOnly(addDays(lagosToday(now), 1));
  // The same filter as the claim below, so a visit that cannot be claimed never comes back in a batch.
  const due = { date: day, status: "confirmed", reminderSent: false, startsAt: { $gt: now } };
  let sent = 0;

  while (Date.now() - started < TIME_BUDGET_MS) {
    const batch = await Appointment.find(due).select("_id").limit(BATCH).lean();
    if (!batch.length) break;
    const results = await Promise.all(batch.map(({ _id }) => claimAndSend(_id, now)));
    sent += results.filter(Boolean).length;
  }

  const left = await Appointment.countDocuments(due);
  if (left) console.error(`[reminders] ran out of time, ${left} reminders not sent`);
  return { day: day.toISOString().slice(0, 10), sent, left };
}

async function claimAndSend(id: unknown, now: Date) {
  const visit = await Appointment.findOneAndUpdate(
    { _id: id, status: "confirmed", reminderSent: false, startsAt: { $gt: now } }, // as in `due`
    { $set: { reminderSent: true } },
    { returnDocument: "after" },
  ).lean<AppointmentLike>();
  if (!visit) return false; // another run took it, or it changed meanwhile

  const { patient, values, untilStart } = await loadParties(visit);
  return Boolean(await notifyUser(patient, "visit_reminder", values, untilStart));
}
