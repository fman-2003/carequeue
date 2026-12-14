import mongoose from "mongoose";
import { connectDB, type Id } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import Appointment from "@/lib/models/Appointment";
import DoctorRequest, { type IDoctorRequest } from "@/lib/models/DoctorRequest";
import { AppError } from "@/lib/security/errors";
import { NOTIFY_FIELDS, closeNotifications, firstName, notifyUser, type Contact } from "@/lib/services/notification.service";
import { runInBackground } from "@/lib/utils/background";
import { doctorTitle } from "@/lib/utils/text";
import { formatDay } from "@/lib/utils/time";
import { describeHours, type ClinicHours, type DoctorSchedule } from "@/lib/utils/schedule";
import {
  ACTIVE_STATUSES,
  DECLINE_REASON_KEYS,
  DOCTOR_DECLINE_REASONS,
  DOCTOR_REQUEST_DAYS,
  type DoctorDeclineReason,
} from "@/lib/constants";
import type { Channel } from "@/lib/notifications/catalog";

/**
 * Choosing a preferred doctor. The patient sends a request; the doctor
 * accepts, or declines with a reason; with no answer in
 * DOCTOR_REQUEST_DAYS days it expires. Only an accepted request changes
 * the patient's doctor. Rules:
 *   - one waiting request per patient (a new one replaces it);
 *   - no request while the patient has an upcoming visit with another
 *     doctor: those visits must be cancelled first;
 *   - while a request waits, booking is paused (appointment.service).
 */

const DAY_MS = 24 * 60 * 60 * 1000;
const CLINIC_HOURS = "name openingTime closingTime slotDurationMinutes workingDays";

type Visit = { date: Date; timeSlot: string; doctorId: { name: string } | null };

/** The first upcoming visit with a doctor other than `doctorId`. It blocks a switch. */
function visitWithAnotherDoctor(patientId: Id, doctorId: Id) {
  return Appointment.findOne({
    patientId,
    doctorId: { $ne: doctorId },
    status: { $in: ACTIVE_STATUSES },
    startsAt: { $gt: new Date() },
  })
    .sort({ startsAt: 1 })
    .select("date timeSlot doctorId")
    .populate("doctorId", "name")
    .lean<Visit>();
}

const visitBlocks = (visit: Visit) =>
  `You have a visit with ${doctorTitle(visit.doctorId?.name, "another doctor")} on ${formatDay(visit.date)} at ${visit.timeSlot.slice(0, 5)}. ` +
  "Cancel it first, then ask for a new doctor.";

const withdrawnBy = (patientId: unknown) => ({ action: "WITHDRAW", actorId: patientId, actorRole: "patient", via: "app" as const });

/** What the Settings card and the dashboard show. */
export async function getDoctorStatus(patientId: string) {
  await connectDB();
  await expireDoctorRequests({ patientId });

  const patient = await User.findById(patientId)
    .select("clinicId preferredDoctorId")
    .populate("preferredDoctorId", "name email phone schedule")
    .lean<{
      clinicId?: unknown;
      preferredDoctorId?: { _id: unknown; name: string; email?: string; phone?: string; schedule?: DoctorSchedule | null } | null;
    }>();
  if (!patient) throw new AppError("Account not found", 404);

  const [clinic, latest] = await Promise.all([
    patient.clinicId ? Clinic.findById(patient.clinicId).select(CLINIC_HOURS).lean<ClinicHours & { name: string }>() : null,
    DoctorRequest.findOne({ patientId })
      .sort({ createdAt: -1 })
      .populate("doctorId", "name")
      .lean<Omit<IDoctorRequest, "doctorId"> & { doctorId: { _id: unknown; name: string } | null }>(),
  ]);

  const doctor = patient.preferredDoctorId;
  const recent = latest?.respondedAt && latest.respondedAt.getTime() > Date.now() - 14 * DAY_MS;
  return {
    clinicName: clinic?.name ?? null,
    doctor: doctor
      ? {
          _id: String(doctor._id),
          name: doctor.name,
          email: doctor.email ?? null,
          phone: doctor.phone ?? null,
          hours: clinic ? describeHours(clinic, doctor.schedule) : null,
        }
      : null,
    pending:
      latest?.status === "pending" && latest.doctorId
        ? { _id: String(latest._id), doctorName: latest.doctorId.name, createdAt: latest.createdAt, expiresAt: latest.expiresAt }
        : null,
    // The latest answer that was not a yes, so the patient knows why.
    lastAnswer:
      (latest?.status === "declined" || latest?.status === "expired") && recent && latest.doctorId
        ? {
            status: latest.status,
            doctorName: latest.doctorId.name,
            reason: latest.reason ? DOCTOR_DECLINE_REASONS[latest.reason].text : null,
            at: latest.respondedAt,
          }
        : null,
  };
}

export async function requestDoctor(patientId: string, doctorId: string) {
  await connectDB();

  const patient = await User.findOne({ _id: patientId, role: "patient" })
    .select("name clinicId preferredDoctorId")
    .lean<{ name: string; clinicId?: mongoose.Types.ObjectId | null; preferredDoctorId?: mongoose.Types.ObjectId | null }>();
  if (!patient?.clinicId) throw new AppError("Choose your clinic first.", 409);
  if (String(patient.preferredDoctorId) === doctorId) throw new AppError("This doctor is already your doctor.", 409);

  const [doctor, clinic] = await Promise.all([
    User.findOne({ _id: doctorId, role: "doctor", clinicId: patient.clinicId }).select(NOTIFY_FIELDS).lean<Contact>(),
    Clinic.findById(patient.clinicId).select("name").lean<{ name: string }>(),
  ]);
  if (!doctor) throw new AppError("Doctor not found at your clinic", 404);

  const visit = await visitWithAnotherDoctor(patientId, doctorId);
  if (visit) throw new AppError(visitBlocks(visit), 409);

  await expireDoctorRequests({ patientId });
  const waiting = await DoctorRequest.findOne({ patientId, status: "pending" }).select("doctorId").lean<{ _id: mongoose.Types.ObjectId; doctorId: mongoose.Types.ObjectId }>();
  if (waiting && String(waiting.doctorId) === doctorId) {
    throw new AppError(`Your request to ${doctorTitle(doctor.name)} is already waiting for an answer.`, 409);
  }
  // A new request replaces the one still waiting.
  if (waiting) {
    const replaced = await DoctorRequest.findOneAndUpdate(
      { _id: waiting._id, status: "pending" },
      { $set: { status: "cancelled", respondedAt: new Date(), via: "app" } },
    );
    if (replaced) await closeNotifications(replaced._id, withdrawnBy(patientId));
  }

  let request;
  try {
    request = await DoctorRequest.create({
      patientId,
      doctorId,
      clinicId: patient.clinicId,
      previousDoctorId: patient.preferredDoctorId ?? null,
      expiresAt: new Date(Date.now() + DOCTOR_REQUEST_DAYS * DAY_MS),
    });
  } catch (err) {
    // Two requests sent at once: the unique index keeps one.
    if ((err as { code?: number }).code === 11000) throw new AppError("You already have a request waiting. Refresh and try again.", 409);
    throw err;
  }

  const sent = request;
  runInBackground("doctor-request", () =>
    notifyUser(
      doctor,
      "doctor_request",
      { doctor: doctor.name, patient: patient.name, clinic: clinic?.name ?? "your clinic", days: String(DOCTOR_REQUEST_DAYS) },
      { ref: { model: "DoctorRequest", id: sent._id }, expiresAt: sent.expiresAt },
    ),
  );
  return { request, doctorName: doctor.name };
}

/** The patient takes back a request still waiting. */
export async function withdrawRequest(patientId: string) {
  await connectDB();
  const request = await DoctorRequest.findOneAndUpdate(
    { patientId, status: "pending" },
    { $set: { status: "cancelled", respondedAt: new Date(), via: "app" } },
  );
  if (!request) throw new AppError("No request is waiting.", 404);
  await closeNotifications(request._id, withdrawnBy(patientId));
  return { message: "Request withdrawn. You can book again." };
}

/**
 * "No preferred doctor": every doctor at the clinic can then see the
 * patient's records, and the patient can book with any of them. Also
 * withdraws a request still waiting.
 */
export async function removeDoctor(patientId: string) {
  await connectDB();
  const waiting = await DoctorRequest.findOneAndUpdate(
    { patientId, status: "pending" },
    { $set: { status: "cancelled", respondedAt: new Date(), via: "app" } },
  );
  if (waiting) await closeNotifications(waiting._id, withdrawnBy(patientId));

  // Returns the document as it was, so the old doctor is known.
  const before = await User.findOneAndUpdate({ _id: patientId, role: "patient" }, { $set: { preferredDoctorId: null } })
    .select("name preferredDoctorId")
    .lean<{ name: string; preferredDoctorId?: unknown }>();
  if (!before) throw new AppError("Account not found", 404);

  if (before.preferredDoctorId) {
    const oldDoctorId = before.preferredDoctorId;
    runInBackground("patient-left", async () => {
      const old = await User.findById(oldDoctorId).select(NOTIFY_FIELDS).lean<Contact>();
      await notifyUser(old, "patient_left", { patient: before.name });
    });
  }
  return { message: "You now have no preferred doctor." };
}

/** The doctor's answer, from the app or WhatsApp (see notification-actions). */
export async function respondToDoctorRequest(
  requestId: string,
  doctorId: string,
  action: "ACCEPT" | "DECLINE",
  { reason, via = "app" }: { reason?: string | null; via?: Channel } = {},
) {
  await connectDB();

  const request = await DoctorRequest.findOne({ _id: requestId, doctorId }).lean<IDoctorRequest>();
  if (!request) throw new AppError("Request not found", 404);
  if (request.status !== "pending") throw new AppError("This request was already answered or withdrawn.", 409);
  if (request.expiresAt <= new Date()) {
    await expireDoctorRequests({ patientId: request.patientId });
    throw new AppError("This request has expired.", 410);
  }

  const [patient, doctor, clinic] = await Promise.all([
    User.findById(request.patientId)
      .select(`${NOTIFY_FIELDS} role clinicId preferredDoctorId`)
      .lean<Contact & { role: string; clinicId?: unknown; preferredDoctorId?: unknown }>(),
    User.findById(doctorId).select("name").lean<{ name: string }>(),
    Clinic.findById(request.clinicId).select("name").lean<{ name: string }>(),
  ]);
  const by = { actorId: doctorId, actorRole: "doctor", via };
  const values = {
    name: firstName(patient?.name),
    doctor: doctor?.name ?? "your doctor",
    clinic: clinic?.name ?? "your clinic",
  };

  if (action === "DECLINE") {
    // A list check, not `in`: `"toString" in {}` is true.
    if (!reason || !DECLINE_REASON_KEYS.includes(reason as DoctorDeclineReason)) {
      throw new AppError("Please pick a reason for declining.", 422);
    }
    const why = DOCTOR_DECLINE_REASONS[reason as DoctorDeclineReason];
    const declined = await DoctorRequest.findOneAndUpdate(
      { _id: requestId, status: "pending" },
      { $set: { status: "declined", reason, respondedAt: new Date(), via } },
    );
    if (!declined) throw new AppError("This request was already answered or withdrawn.", 409);
    await closeNotifications(request._id, { action: "DECLINE", ...by, reason: why.short });
    runInBackground("doctor-request-declined", () => notifyUser(patient, "doctor_request_declined", { ...values, reason: why.text }));
    return { message: `You declined ${patient?.name ?? "the patient"}. They will see: ${why.text}` };
  }

  // ACCEPT. The patient must still be at this clinic, with no upcoming
  // visit with another doctor. If not, the request is cancelled.
  const cancel = async () => {
    await DoctorRequest.updateOne({ _id: requestId, status: "pending" }, { $set: { status: "cancelled", respondedAt: new Date(), via: "system" } });
    await closeNotifications(request._id, { action: "UNAVAILABLE", via: "system" });
  };
  if (!patient || patient.role !== "patient" || String(patient.clinicId) !== String(request.clinicId)) {
    await cancel();
    throw new AppError("This patient is no longer at your clinic, so the request was cancelled.", 409);
  }
  if (await visitWithAnotherDoctor(request.patientId, doctorId)) {
    await cancel();
    throw new AppError("This patient now has a visit with another doctor, so the request was cancelled. They can ask again later.", 409);
  }

  // The request and the patient's doctor change together, or not at all.
  const session = await mongoose.startSession();
  try {
    await session.withTransaction(async () => {
      const claimed = await DoctorRequest.findOneAndUpdate(
        { _id: requestId, status: "pending" },
        { $set: { status: "accepted", respondedAt: new Date(), via } },
        { session },
      );
      if (!claimed) throw new AppError("This request was already answered or withdrawn.", 409);
      const moved = await User.updateOne(
        { _id: request.patientId, role: "patient", clinicId: request.clinicId },
        { $set: { preferredDoctorId: doctorId } },
        { session },
      );
      if (!moved.matchedCount) throw new AppError("This patient is no longer at your clinic.", 409);
    });
  } finally {
    await session.endSession();
  }

  await closeNotifications(request._id, { action: "ACCEPT", ...by });
  const oldDoctorId = patient.preferredDoctorId && String(patient.preferredDoctorId) !== doctorId ? patient.preferredDoctorId : null;
  runInBackground("doctor-request-accepted", async () => {
    const old = oldDoctorId ? await User.findById(oldDoctorId).select(NOTIFY_FIELDS).lean<Contact>() : null;
    await Promise.allSettled([
      notifyUser(patient, "doctor_request_accepted", values),
      old ? notifyUser(old, "patient_left", { patient: patient.name }) : null,
    ]);
  });
  return { message: `${patient.name} is now your patient.` };
}

/** Requests with no answer in time. Run by the sweep and the daily cron; tells the patient. */
export async function expireDoctorRequests({ patientId }: { patientId?: Id } = {}) {
  await connectDB();
  const due = await DoctorRequest.find({
    status: "pending",
    expiresAt: { $lte: new Date() },
    ...(patientId ? { patientId } : {}),
  })
    .select("_id patientId doctorId")
    .limit(100)
    .lean<{ _id: mongoose.Types.ObjectId; patientId: mongoose.Types.ObjectId; doctorId: mongoose.Types.ObjectId }[]>();

  let expired = 0;
  for (const request of due) {
    const claimed = await DoctorRequest.findOneAndUpdate(
      { _id: request._id, status: "pending" },
      { $set: { status: "expired", respondedAt: new Date(), via: "system" } },
    );
    if (!claimed) continue;
    expired++;
    await closeNotifications(request._id, { action: "EXPIRE", via: "system" });
    runInBackground("doctor-request-expired", async () => {
      const [patient, doctor] = await Promise.all([
        User.findById(request.patientId).select(NOTIFY_FIELDS).lean<Contact>(),
        User.findById(request.doctorId).select("name").lean<{ name: string }>(),
      ]);
      await notifyUser(patient, "doctor_request_expired", { name: firstName(patient?.name), doctor: doctor?.name ?? "the doctor" });
    });
  }
  return expired;
}
