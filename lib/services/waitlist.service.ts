import mongoose from "mongoose";
import { connectDB, type Id } from "@/lib/db";
import Waitlist from "@/lib/models/Waitlist";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import { AppError } from "@/lib/security/errors";
import { NOTIFY_FIELDS, closeNotifications, firstName, notifyUser, type Contact } from "@/lib/services/notification.service";
import { isBookableSlot, type ClinicHours, type DoctorSchedule } from "@/lib/utils/generateSlots";
import { slotTimes, lagosToday, dateOnly, formatDay, toYmd } from "@/lib/utils/time";
import { runInBackground } from "@/lib/utils/background";
import { ACTIVE_STATUSES } from "@/lib/constants";
import type { Channel } from "@/lib/notifications/catalog";

/**
 * The waitlist: a patient with a booking asks for an earlier slot with the
 * same doctor. When a slot frees up, the patient who has waited longest
 * (oldest entry) and whose booking is later than the freed slot gets a
 * 45-minute offer, in the app and on WhatsApp. Declining keeps the current
 * booking and leaves the waitlist.
 */

export const OFFER_MINUTES = 45;
const OPEN = ["waiting", "notified"];


/** Entries are served oldest first, so the place is 1 + the waiting entries before it. */
async function placeInQueue(doctorId: unknown, createdAt: Date) {
  return 1 + (await Waitlist.countDocuments({ doctorId, status: "waiting", createdAt: { $lt: createdAt } }));
}

export async function joinWaitlist(appointmentId: string, patientId: string) {
  await connectDB();

  const appointment = await Appointment.findOne({ _id: appointmentId, patientId, status: "confirmed" });
  if (!appointment) {
    throw new AppError("Only your confirmed appointments can go on the waitlist.", 404);
  }
  if (appointment.startsAt.getTime() <= Date.now()) {
    throw new AppError("This appointment has already started.", 409);
  }

  const existing = await Waitlist.exists({ appointmentId, status: { $in: OPEN } });
  if (existing) throw new AppError("You are already on the waitlist for this appointment.", 409);

  const entry = await Waitlist.create({
    patientId: appointment.patientId,
    clinicId: appointment.clinicId,
    doctorId: appointment.doctorId,
    appointmentId: appointment._id,
    date: appointment.date,
    timeSlot: appointment.timeSlot,
    status: "waiting",
  });

  // The notification is sent after the response, so it never slows it.
  runInBackground("waitlist-joined", async () => {
    const [place, patient, doctor] = await Promise.all([
      placeInQueue(appointment.doctorId, entry.createdAt),
      User.findById(patientId).select(NOTIFY_FIELDS).lean<Contact>(),
      User.findById(appointment.doctorId).select("name").lean<{ name: string }>(),
    ]);
    await notifyUser(patient, "waitlist_joined", {
      name: firstName(patient?.name),
      doctor: doctor?.name ?? "your doctor",
      place: String(place),
    });
  });

  return entry;
}

/** Closes the waitlist entry tied to an appointment, and passes on any open offer. */
export async function removeFromWaitlist(appointmentId: unknown) {
  await connectDB();
  const open = await Waitlist.find({ appointmentId, status: { $in: OPEN } }).lean();
  if (!open.length) return;
  await Waitlist.updateMany({ _id: { $in: open.map((e) => e._id) }, status: { $in: OPEN } }, { $set: { status: "removed" } });
  await closeNotifications(open.map((e) => e._id), { action: "UNAVAILABLE", via: "system" });
  for (const entry of open) {
    if (entry.status === "notified" && entry.offeredDate && entry.offeredTimeSlot) {
      await triggerWaitlist(String(entry.clinicId), String(entry.doctorId), entry.offeredDate, entry.offeredTimeSlot);
    }
  }
}

/** Offers a freed slot to the next patient in line, if anyone wants it. */
export async function triggerWaitlist(clinicId: string, doctorId: string, freedDate: Date, freedTimeSlot: string) {
  await connectDB();

  const freedStart = slotTimes(freedDate, freedTimeSlot).startsAt;
  // A slot that starts within the offer window cannot be used in time.
  if (freedStart.getTime() < Date.now() + OFFER_MINUTES * 60_000) return null;

  const [clinic, doctor] = await Promise.all([
    Clinic.findById(clinicId).select("name openingTime closingTime slotDurationMinutes workingDays").lean<ClinicHours & { name: string }>(),
    User.findById(doctorId).select("name schedule").lean<{ name: string; schedule?: DoctorSchedule | null }>(),
  ]);
  if (!clinic || !doctor) return null;

  // The doctor may have changed their hours since this slot was booked.
  // A time they no longer work is not offered again.
  if (!isBookableSlot(clinic, toYmd(freedDate), freedTimeSlot, { schedule: doctor.schedule })) return null;

  // Still free? It may have been rebooked since it was cancelled.
  const taken = await Appointment.exists({ doctorId, startsAt: freedStart, status: { $in: ACTIVE_STATUSES } });
  if (taken) return null;

  const candidates = await Waitlist.find({
    clinicId,
    doctorId: new mongoose.Types.ObjectId(doctorId),
    status: "waiting",
  })
    .sort({ createdAt: 1 })
    .lean();

  const next = candidates.find((entry) => slotTimes(entry.date, entry.timeSlot).startsAt > freedStart);
  if (!next) return null;

  // Conditional update, so two triggers cannot both claim one entry.
  const now = new Date();
  const expiresAt = new Date(now.getTime() + OFFER_MINUTES * 60_000);
  const claimed = await Waitlist.findOneAndUpdate(
    { _id: next._id, status: "waiting" },
    { $set: { status: "notified", notifiedAt: now, expiresAt, offeredDate: freedDate, offeredTimeSlot: freedTimeSlot } },
  );
  if (!claimed) return null;

  const patient = await User.findById(next.patientId).select(NOTIFY_FIELDS).lean<Contact>();
  await notifyUser(
    patient,
    "waitlist_offer",
    {
      name: firstName(patient?.name),
      doctor: doctor.name,
      clinic: clinic.name,
      day: formatDay(freedDate),
      time: freedTimeSlot.slice(0, 5),
      minutes: String(OFFER_MINUTES),
    },
    { ref: { model: "Waitlist", id: next._id }, expiresAt },
  );

  return next;
}

/**
 * Marks one open offer as expired and offers the slot to the next person.
 * `patientId` limits it to that patient's own entry (the route uses it).
 */
export async function expireOffer(entryId: string, patientId?: string) {
  await connectDB();
  const filter: Record<string, unknown> = { _id: entryId, status: "notified", expiresAt: { $lte: new Date() } };
  if (patientId) filter.patientId = patientId;

  const entry = await Waitlist.findOneAndUpdate(filter, { $set: { status: "expired" } });
  if (!entry) return false;

  await closeNotifications(entry._id, { action: "EXPIRE", via: "system" });
  if (entry.offeredDate && entry.offeredTimeSlot) {
    await triggerWaitlist(String(entry.clinicId), String(entry.doctorId), entry.offeredDate, entry.offeredTimeSlot);
  }
  return true;
}

/** Expires every offer whose time is up, so the next patient gets the slot. */
export async function expireDueOffers() {
  await connectDB();
  const due = await Waitlist.find({ status: "notified", expiresAt: { $lte: new Date() } }).select("_id").limit(50).lean();
  let expired = 0;
  for (const entry of due) if (await expireOffer(String(entry._id))) expired++;
  return expired;
}

/** Cron: expire stale offers, and drop entries whose own booking day has come. */
export async function cleanUpWaitlist() {
  const expired = await expireDueOffers();
  const removed = await Waitlist.updateMany(
    { status: "waiting", date: { $lte: dateOnly(lagosToday()) } },
    { $set: { status: "removed" } },
  );
  return { expired, removed: removed.modifiedCount };
}

export async function respondToWaitlist(
  waitlistId: string,
  patientId: string,
  response: "ACCEPT" | "DECLINE",
  via: Channel = "app",
) {
  await connectDB();

  const entry = await Waitlist.findOne({ _id: waitlistId, patientId });
  if (!entry) throw new AppError("Waitlist entry not found", 404);
  if (entry.status !== "notified" || !entry.offeredDate || !entry.offeredTimeSlot) {
    throw new AppError("This offer is no longer open.", 409);
  }

  if (entry.expiresAt && new Date() > entry.expiresAt) {
    await expireOffer(waitlistId);
    throw new AppError("Your offer has expired. We have moved to the next patient.", 410);
  }

  const by = { actorId: patientId, actorRole: "patient", via };

  if (response === "DECLINE") {
    const declined = await Waitlist.findOneAndUpdate({ _id: waitlistId, status: "notified" }, { $set: { status: "declined" } });
    if (!declined) throw new AppError("This offer is no longer open.", 409);
    await closeNotifications(entry._id, { action: "DECLINE", ...by });
    await triggerWaitlist(String(entry.clinicId), String(entry.doctorId), entry.offeredDate, entry.offeredTimeSlot);
    return { message: "You declined the earlier time. You keep your current visit." };
  }

  /**
   * ACCEPT, in one transaction: cancel the later booking and create the
   * earlier one together. The order matters: a patient may hold one
   * active booking a day, so the old one must be cancelled first when
   * both are on the same day. If the new slot was taken meanwhile, the
   * unique index rejects it and nothing changes.
   */
  const session = await mongoose.startSession();
  let newAppointment;
  try {
    await session.withTransaction(async () => {
      const claimed = await Waitlist.findOneAndUpdate(
        { _id: waitlistId, status: "notified" },
        { $set: { status: "accepted" } },
        { session },
      );
      if (!claimed) throw new AppError("This offer is no longer open.", 409);

      await Appointment.updateOne(
        { _id: entry.appointmentId, status: { $in: ACTIVE_STATUSES } },
        { $set: { status: "cancelled" } },
        { session },
      );

      [newAppointment] = await Appointment.create(
        [
          {
            patientId: entry.patientId,
            clinicId: entry.clinicId,
            doctorId: entry.doctorId,
            date: entry.offeredDate,
            timeSlot: entry.offeredTimeSlot,
            status: "confirmed",
          },
        ],
        { session },
      );
    });
  } catch (err) {
    if ((err as { code?: number }).code === 11000) {
      await Waitlist.updateOne({ _id: waitlistId, status: "notified" }, { $set: { status: "waiting" } });
      await closeNotifications(entry._id, { action: "UNAVAILABLE", via: "system" });
      throw new AppError("Sorry, this time was just taken. You are still on the waitlist.", 409);
    }
    throw err;
  } finally {
    await session.endSession();
  }

  const booked = newAppointment! as { _id: Id; startsAt: Date };
  // The offer is answered, and the old booking's buttons no longer apply.
  await closeNotifications(entry._id, { action: "ACCEPT", ...by });
  await closeNotifications(entry.appointmentId, { action: "CANCEL", ...by });

  // The patient's original later slot is now free for the next person.
  const offeredDate = entry.offeredDate;
  const offeredTimeSlot = entry.offeredTimeSlot;
  runInBackground("waitlist-accepted", async () => {
    const [original, patient, doctor, clinic] = await Promise.all([
      Appointment.findById(entry.appointmentId).select("clinicId doctorId date timeSlot").lean(),
      User.findById(entry.patientId).select(NOTIFY_FIELDS).lean<Contact>(),
      User.findById(entry.doctorId).select("name").lean<{ name: string }>(),
      Clinic.findById(entry.clinicId).select("name").lean<{ name: string }>(),
    ]);
    await Promise.allSettled([
      original ? triggerWaitlist(String(original.clinicId), String(original.doctorId), original.date, original.timeSlot) : null,
      notifyUser(
        patient,
        "appointment_confirmed",
        {
          name: firstName(patient?.name),
          doctor: doctor?.name ?? "your doctor",
          clinic: clinic?.name ?? "your clinic",
          day: formatDay(offeredDate),
          time: offeredTimeSlot.slice(0, 5),
        },
        { ref: { model: "Appointment", id: booked._id }, expiresAt: booked.startsAt },
      ),
    ]);
  });

  return {
    message: `Done. Your visit is now on ${formatDay(offeredDate)} at ${offeredTimeSlot.slice(0, 5)}.`,
    appointment: newAppointment,
  };
}

/** Open entries. Patients see their own, doctors theirs, admins the clinic's. */
export async function getWaitlist(viewer: { role: string; userId: string; clinicId: string }) {
  await connectDB();
  const filter: Record<string, unknown> = { clinicId: viewer.clinicId, status: { $in: OPEN } };
  if (viewer.role === "patient") filter.patientId = viewer.userId;
  if (viewer.role === "doctor") filter.doctorId = viewer.userId;

  const entries = await Waitlist.find(filter)
    .populate("patientId", "name phone")
    .populate("doctorId", "name")
    .populate("appointmentId", "startsAt")
    .sort({ createdAt: 1 })
    .limit(200)
    .lean<{ _id: unknown; status: string; doctorId: { _id: unknown } | null; createdAt: Date }[]>();

  if (viewer.role !== "patient") return entries;

  // A patient has only a few entries, so one count each is cheap.
  return Promise.all(
    entries.map(async (entry) => ({
      ...entry,
      place: entry.status === "waiting" && entry.doctorId ? await placeInQueue(entry.doctorId._id, entry.createdAt) : null,
    })),
  );
}
