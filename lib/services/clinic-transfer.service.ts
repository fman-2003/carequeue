import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import Appointment from "@/lib/models/Appointment";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import DoctorRequest from "@/lib/models/DoctorRequest";
import { AppError } from "@/lib/security/errors";
import { afterStatusChange, type AppointmentLike } from "@/lib/services/appointment-events";
import { closeNotifications } from "@/lib/services/notification.service";
import { runInBackground } from "@/lib/utils/background";
import { ACTIVE_STATUSES, TRANSFER_RULES } from "@/lib/constants";
import type { ClinicTransferInput } from "@/lib/validations/clinic-transfer.schema";

/**
 * A patient moving to another clinic. Doctors and admins never move:
 * their clinic is set once. For patients the rules are:
 *   - at most 2 changes in any 12 months, and 30 days between changes;
 *   - a reason, consent to share records, and the password again;
 *   - not while a visit is less than 24 hours away;
 *   - other upcoming bookings are cancelled (the old clinic is told);
 *   - a doctor request still waiting is cancelled: the patient starts at
 *     the new clinic with no preferred doctor.
 * Everything is written in one transaction: all of it happens, or none.
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const YEAR_MS = 365 * DAY_MS;

type Upcoming = AppointmentLike & {
  doctorId: { _id: unknown; name: string } | unknown;
};

export async function getTransferStatus(patientId: string, now = Date.now()) {
  await connectDB();

  const [user, recent, upcoming] = await Promise.all([
    User.findById(patientId).select("role clinicId").lean<{ role: string; clinicId: unknown }>(),
    ClinicTransfer.find({ patientId, createdAt: { $gte: new Date(now - YEAR_MS) } })
      .sort({ createdAt: 1 })
      .select("createdAt")
      .lean<{ createdAt: Date }[]>(),
    Appointment.find({ patientId, status: { $in: ACTIVE_STATUSES }, startsAt: { $gte: new Date(now) } })
      .sort({ startsAt: 1 })
      .populate("doctorId", "name")
      .populate("clinicId", "name")
      .select("date timeSlot startsAt status doctorId clinicId patientId")
      .lean<Upcoming[]>(),
  ]);

  if (!user || user.role !== "patient") throw new AppError("Only patients can change clinic", 403);

  const used = recent.length;
  // The dates when each limit lifts. A year slot frees up 12 months after
  // the older of the last two changes.
  const yearFreesAt = used >= TRANSFER_RULES.maxPerYear ? recent[used - TRANSFER_RULES.maxPerYear].createdAt.getTime() + YEAR_MS : 0;
  const cooldownEndsAt = used ? recent[used - 1].createdAt.getTime() + TRANSFER_RULES.cooldownDays * DAY_MS : 0;
  const waitUntil = Math.max(yearFreesAt, cooldownEndsAt);

  const tooSoon = upcoming.find((a) => a.startsAt.getTime() < now + TRANSFER_RULES.blockWithinHours * 3600_000);

  let blockedReason: string | null = null;
  if (!user.clinicId) blockedReason = "You have not picked a clinic yet. Choose one first.";
  else if (waitUntil > now) {
    blockedReason =
      yearFreesAt > now
        ? `You have changed clinic ${TRANSFER_RULES.maxPerYear} times in the last 12 months.`
        : `You changed clinic less than ${TRANSFER_RULES.cooldownDays} days ago.`;
  } else if (tooSoon) {
    blockedReason = "You have a visit in the next 24 hours. You can change clinic after it.";
  }

  return {
    currentClinicId: user.clinicId ? String(user.clinicId) : null,
    changesUsed: used,
    changesLeft: Math.max(0, TRANSFER_RULES.maxPerYear - used),
    nextAllowedAt: waitUntil > now ? new Date(waitUntil) : null,
    canTransfer: blockedReason === null,
    blockedReason,
    // Shown on the review step: these will be cancelled.
    toCancel: upcoming,
  };
}

export async function transferClinic(patientId: string, input: ClinicTransferInput) {
  await connectDB();

  const user = await User.findById(patientId).select("+password role clinicId");
  if (!user || user.role !== "patient") throw new AppError("Only patients can change clinic", 403);

  // Asked again so a stolen or unattended session cannot move someone's records.
  if (!(await user.comparePassword(input.password))) {
    throw new AppError("Your password is not correct.", 401);
  }

  const fromClinicId = user.clinicId;
  if (!fromClinicId) throw new AppError("You have not picked a clinic yet. Choose one first.", 409);
  if (String(fromClinicId) === input.toClinicId) throw new AppError("You are already at this clinic.", 409);

  const toClinic = await Clinic.findOne({ _id: input.toClinicId, isActive: true }).select("name").lean<{ _id: unknown; name: string }>();
  if (!toClinic) throw new AppError("Clinic not found", 404);

  const status = await getTransferStatus(patientId);
  if (!status.canTransfer) throw new AppError(status.blockedReason ?? "You cannot change clinic right now.", 409);

  const now = new Date();
  let cancelled: AppointmentLike[] = [];
  let withdrawnRequest: unknown = null;

  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      // Checked again inside the transaction, in case two requests race.
      const count = await ClinicTransfer.countDocuments({
        patientId,
        createdAt: { $gte: new Date(now.getTime() - YEAR_MS) },
      }).session(session);
      if (count >= TRANSFER_RULES.maxPerYear) throw new AppError("You have used your clinic changes for this year.", 409);

      // Only matches while the patient is still at the old clinic.
      const moved = await User.updateOne(
        { _id: patientId, clinicId: fromClinicId },
        { $set: { clinicId: input.toClinicId, preferredDoctorId: null } },
        { session },
      );
      if (moved.modifiedCount === 0) throw new AppError("Your clinic was just changed. Refresh and try again.", 409);

      const upcoming = await Appointment.find({
        patientId,
        status: { $in: ACTIVE_STATUSES },
        startsAt: { $gte: now },
      })
        .session(session)
        .lean<AppointmentLike[]>();

      if (upcoming.some((a) => a.startsAt.getTime() < now.getTime() + TRANSFER_RULES.blockWithinHours * 3600_000)) {
        throw new AppError("You have a visit in the next 24 hours. You can change clinic after it.", 409);
      }

      await Appointment.updateMany(
        { _id: { $in: upcoming.map((a) => a._id) }, status: { $in: ACTIVE_STATUSES } },
        { $set: { status: "cancelled" } },
        { session },
      );

      await ClinicTransfer.create(
        [
          {
            patientId,
            fromClinicId,
            toClinicId: input.toClinicId,
            reason: input.reason,
            note: input.note,
            consentAt: now,
            cancelledAppointmentIds: upcoming.map((a) => a._id),
          },
        ],
        { session },
      );

      const waiting = await DoctorRequest.findOneAndUpdate(
        { patientId, status: "pending" },
        { $set: { status: "cancelled", respondedAt: now, via: "system" } },
        { session },
      );

      cancelled = upcoming;
      withdrawnRequest = waiting?._id ?? null;
    });
  } finally {
    await session.endSession();
  }

  // After the commit: buttons about the old visits and request stop
  // working, both sides are told, and the freed slots are offered.
  const byPatient = { actorId: patientId, actorRole: "patient", via: "app" as const };
  await closeNotifications(cancelled.map((a) => a._id), { action: "CANCEL", ...byPatient });
  await closeNotifications(withdrawnRequest, { action: "WITHDRAW", ...byPatient });
  for (const appt of cancelled) {
    runInBackground("clinic-transfer", () => afterStatusChange({ ...appt, status: "cancelled" }, appt.status));
  }

  return { clinic: toClinic, cancelledCount: cancelled.length };
}
