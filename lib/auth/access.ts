import { NextResponse } from "next/server";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Appointment from "@/lib/models/Appointment";
import RecordAccessLog, { type AccessResource } from "@/lib/models/RecordAccessLog";
import { TokenPayload } from "@/lib/auth/jwt";
import { isValidObjectId } from "@/lib/auth/middleware";

/**
 * Who can see which patient data. Minimum necessary access:
 *   - a patient reaches their own records, and nothing else;
 *   - a doctor reaches a patient's records only while the patient is at
 *     the doctor's clinic AND has this doctor as their preferred doctor,
 *     or has no preferred doctor (then every doctor there may help them,
 *     which the patient is told when they choose that). The doctor then
 *     sees the patient's whole history, because records follow the patient;
 *   - a doctor always keeps the notes of visits they ran themselves, while
 *     the patient is at their clinic (authorizeAppointment);
 *   - an admin runs scheduling and sees no clinical content at all;
 *   - after a patient moves clinic, the old clinic keeps its appointment
 *     rows (with the name masked) but loses all record access.
 * The clinic and doctor are always checked live in the database, never
 * trusted from the request.
 */

type AccessResult =
  | { patientId: string; error: null }
  | { patientId: null; error: NextResponse };

const deny = (message: string, status: number): AccessResult => ({
  patientId: null,
  error: NextResponse.json({ error: message }, { status }),
});

/**
 * An id as text, from text or from an ObjectId (what documents read from
 * the database hold). Anything else, such as `{ $ne: null }`, is refused.
 */
function idText(value: unknown): string | null {
  return mongoose.isObjectIdOrHexString(value) ? String(value) : null;
}

/** True while the patient is registered at this clinic right now. */
export async function isPatientAtClinic(patientId: unknown, clinicId: string | undefined) {
  const id = idText(patientId);
  if (!clinicId || !id) return false;
  await connectDB();
  return Boolean(await User.exists({ _id: id, role: "patient", clinicId }));
}

/**
 * True when this doctor may open the patient's records: the patient is at
 * the doctor's clinic and chose this doctor, or chose no doctor.
 */
export async function canDoctorSeePatient(doctorId: string, clinicId: string | undefined, patientId: unknown) {
  const id = idText(patientId);
  if (!clinicId || !id) return false;
  await connectDB();
  return Boolean(await User.exists({ _id: id, role: "patient", clinicId, preferredDoctorId: { $in: [doctorId, null] } }));
}

/**
 * Notes that a doctor opened a patient's records. Patients see this as
 * "Who viewed my records". Repeat views of the same part within 15
 * minutes count once, so paging through a chart is one entry.
 * Never blocks or fails the request it belongs to.
 */
export function logRecordAccess(payload: Pick<TokenPayload, "userId" | "role" | "clinicId">, patientId: string, resource: AccessResource) {
  if (payload.role !== "doctor") return;
  const since = new Date(Date.now() - 15 * 60 * 1000);
  RecordAccessLog.updateOne(
    { viewerId: payload.userId, patientId, resource, createdAt: { $gte: since } },
    { $setOnInsert: { viewerRole: "doctor", clinicId: payload.clinicId ?? null } },
    { upsert: true },
  ).catch((err) => console.error("[access-log] write failed", err));
}

/**
 * Resolves and authorizes the patient whose clinical records are asked
 * for. `requested` comes from the request and is untrusted.
 */
export async function resolvePatientAccess(
  payload: TokenPayload,
  requested: unknown,
  resource?: AccessResource,
): Promise<AccessResult> {
  if (payload.role === "patient") {
    // A patient may only name their own record. Someone else's id is
    // refused, not silently swapped.
    if (requested !== undefined && requested !== null && requested !== "") {
      if (!isValidObjectId(requested) || requested !== payload.userId) {
        return deny("You can only access your own records", 403);
      }
    }
    return { patientId: payload.userId, error: null };
  }

  if (payload.role !== "doctor") {
    return deny("You do not have permission to access patient records", 403);
  }

  if (!isValidObjectId(requested)) {
    return deny("A valid patientId is required", 400);
  }

  if (!payload.clinicId) {
    return deny("No clinic is associated with your account", 403);
  }

  // One response for "no such patient" and "not your patient", so the
  // endpoint cannot be used to test whether an id exists.
  if (!(await canDoctorSeePatient(payload.userId, payload.clinicId, requested))) {
    return deny("Patient not found or not one of your patients", 404);
  }

  if (resource) logRecordAccess(payload, requested, resource);
  return { patientId: requested, error: null };
}

type AppointmentDoc = {
  _id: unknown;
  patientId: unknown;
  doctorId: unknown;
  clinicId: unknown;
  status: string;
};

/**
 * Authorizes access to one appointment: its patient, its doctor, or the
 * admin of the clinic that owns it.
 *
 * `clinical: true` is for reads of the visit record behind it. Then a
 * doctor also needs the patient to still be at the doctor's clinic, and
 * admins are refused.
 */
export async function authorizeAppointment(
  payload: TokenPayload,
  appointmentId: unknown,
  options: { clinical?: boolean } = {},
) {
  if (!isValidObjectId(appointmentId)) {
    return {
      appointment: null,
      error: NextResponse.json({ error: "A valid appointment id is required" }, { status: 400 }),
    };
  }

  await connectDB();

  const appointment = await Appointment.findById(appointmentId)
    .select("patientId doctorId clinicId status")
    .lean<AppointmentDoc>();

  // One 404 for "does not exist" and "not yours" alike: a 403 would
  // confirm that the id is real.
  const denied = {
    appointment: null,
    error: NextResponse.json({ error: "Appointment not found" }, { status: 404 }),
  };

  if (!appointment) return denied;

  const patientId = String(appointment.patientId);
  const doctorId = String(appointment.doctorId);
  const clinicId = String(appointment.clinicId);

  let allowed =
    (payload.role === "patient" && patientId === payload.userId) ||
    (payload.role === "doctor" && doctorId === payload.userId && clinicId === payload.clinicId) ||
    (payload.role === "admin" && !options.clinical && Boolean(payload.clinicId) && clinicId === payload.clinicId);

  if (allowed && options.clinical && payload.role === "doctor") {
    allowed = await isPatientAtClinic(patientId, payload.clinicId);
    if (allowed) logRecordAccess(payload, patientId, "visits");
  }

  if (!allowed) return denied;

  return { appointment, error: null };
}

/**
 * After a patient moves clinic, the old clinic keeps its appointment rows
 * (so its numbers stay right) but no longer sees who the patient is.
 * `patient` must include its current clinicId; it is removed here.
 */
export function visiblePatient<P extends { clinicId?: unknown }>(
  patient: P | null,
  viewer: { role: string; clinicId?: string },
) {
  if (!patient) return patient;
  const { clinicId, ...rest } = patient;
  if (viewer.role !== "patient" && String(clinicId) !== viewer.clinicId) {
    return { _id: null, name: "Transferred patient", transferred: true as const };
  }
  return rest;
}
