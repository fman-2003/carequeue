import { connectDB } from "@/lib/db";
import MedicalProfile from "@/lib/models/MedicalProfile";
import VisitRecord from "@/lib/models/VisitRecord";
import MedicalDocument from "@/lib/models/MedicalDocument";
import Appointment from "@/lib/models/Appointment";
import RecordAccessLog from "@/lib/models/RecordAccessLog";
import { AppError } from "@/lib/security/errors";
import { escapeRegex } from "@/lib/utils/text";
import {
  MAX_MEDICATIONS,
  MedicalProfileInput,
  MedicationInput,
  VisitRecordInput,
  UpdateVisitRecordInput,
} from "@/lib/validations/ehr.schema";

/**
 * These functions assume the caller has already been authorized against
 * the patient — see lib/auth/access.ts. They do not re-derive access,
 * so every route that reaches them must resolve the patient first.
 */

// MEDICAL PROFILE
export async function getMedicalProfile(patientId: string) {
  await connectDB();

  return await MedicalProfile.findOne({ patientId }).lean();
}

export async function upsertMedicalProfile(
  patientId: string,
  data: MedicalProfileInput,
) {
  await connectDB();

  return await MedicalProfile.findOneAndUpdate(
    { patientId },
    // patientId is set from the server's own value on insert; `data` has
    // already been through the schema, so it cannot carry it. The profile
    // has no clinic: it belongs to the patient and follows them.
    { $set: data, $setOnInsert: { patientId } },
    { returnDocument: "after", upsert: true, setDefaultsOnInsert: true },
  );
}

// CURRENT MEDICINES (a doctor edits them in the patient chart)
type Medicines = { currentMedications?: (MedicationInput & { _id: unknown })[] } | null;

/**
 * Adds one medicine. `$push` changes only this list, so a doctor never
 * overwrites what the patient saved in their profile at the same time.
 * The "not already listed" and "not full" checks sit in the update's own
 * filter, so two requests at once (two doctors, a double click) cannot both
 * pass them. Creates the profile first if the patient has none yet.
 */
export async function addMedication(patientId: string, medication: MedicationInput) {
  await connectDB();

  await MedicalProfile.updateOne({ patientId }, { $setOnInsert: { patientId } }, { upsert: true, setDefaultsOnInsert: true }).catch(
    (err: { code?: number }) => {
      // 11000: another request created the profile a moment earlier. Fine.
      if (err?.code !== 11000) throw err;
    },
  );

  const sameName = new RegExp(`^${escapeRegex(medication.name)}$`, "i");
  const profile = await MedicalProfile.findOneAndUpdate(
    {
      patientId,
      // Fewer than MAX_MEDICATIONS: the last allowed position is still empty.
      [`currentMedications.${MAX_MEDICATIONS - 1}`]: { $exists: false },
      "currentMedications.name": { $not: sameName },
    },
    { $push: { currentMedications: medication } },
    { returnDocument: "after", runValidators: true },
  )
    .select("currentMedications")
    .lean<Medicines>();
  if (profile) return profile.currentMedications ?? [];

  // Nothing matched: say which check stopped it.
  const current = await MedicalProfile.findOne({ patientId }).select("currentMedications").lean<Medicines>();
  if (current?.currentMedications?.some((m) => sameName.test(m.name))) {
    throw new AppError(`${medication.name} is already on the list`, 409);
  }
  throw new AppError(`A patient can have at most ${MAX_MEDICATIONS} medicines listed`, 400);
}

/** Removes one medicine by its id. */
export async function removeMedication(patientId: string, medicationId: string) {
  await connectDB();

  const profile = await MedicalProfile.findOneAndUpdate(
    { patientId, "currentMedications._id": medicationId },
    { $pull: { currentMedications: { _id: medicationId } } },
    { returnDocument: "after" },
  )
    .select("currentMedications")
    .lean<Medicines>();
  // Already gone (another doctor removed it) reads the same as never there.
  if (!profile) throw new AppError("That medicine is no longer on the list", 404);
  return profile.currentMedications ?? [];
}

// VISIT RECORDS
export async function getVisitRecords(patientId: string, { withNotes = true, limit = 0 } = {}) {
  await connectDB();

  // Every clinic's records, newest first: the record follows the patient.
  // The patient's own view leaves out the doctor's working notes.
  const query = VisitRecord.find({ patientId });
  if (!withNotes) query.select("-clinicalNotes");
  return await query
    .populate("doctorId", "name")
    .populate("clinicId", "name")
    .populate("appointmentId", "date timeSlot")
    .sort({ createdAt: -1 })
    .limit(limit) // 0 means no limit
    .lean();
}

export async function getVisitRecordByAppointment(appointmentId: string) {
  await connectDB();
  return await VisitRecord.findOne({ appointmentId })
    .populate("doctorId", "name")
    .lean();
}

export async function createVisitRecord(
  data: VisitRecordInput,
  doctorId: string,
  clinicId: string,
) {
  await connectDB();

  /**
   * The appointment must be this doctor's and already completed. This is
   * also what ties the record to a real clinical encounter rather than
   * letting a doctor write notes against an arbitrary appointment id.
   */
  const appointment = await Appointment.findOne({
    _id: data.appointmentId,
    doctorId,
    status: "completed",
  });

  if (!appointment) {
    throw new AppError(
      "Appointment not found, not yours, or not yet completed",
      404,
    );
  }

  // The record's patient must be the appointment's patient — otherwise a
  // valid appointment could be used to file notes on a third party.
  if (appointment.patientId.toString() !== data.patientId) {
    throw new AppError(
      "This patient is not the patient on the appointment",
      400,
    );
  }

  const existing = await VisitRecord.findOne({
    appointmentId: data.appointmentId,
  });
  if (existing) {
    throw new AppError(
      "A visit record already exists for this appointment",
      409,
    );
  }

  return await VisitRecord.create({
    ...data,
    doctorId,
    clinicId,
    patientId: data.patientId,
    followUpDate: data.followUpDate ? new Date(data.followUpDate) : undefined,
  });
}

export async function updateVisitRecord(
  appointmentId: string,
  doctorId: string,
  data: UpdateVisitRecordInput,
) {
  await connectDB();

  // Scoped to the authoring doctor: one clinician cannot rewrite
  // another's clinical notes.
  const record = await VisitRecord.findOneAndUpdate(
    { appointmentId, doctorId },
    {
      $set: {
        ...data,
        ...(data.followUpDate
          ? { followUpDate: new Date(data.followUpDate) }
          : {}),
      },
    },
    { returnDocument: "after", runValidators: true },
  );

  if (!record) {
    throw new AppError("Visit record not found or access denied", 404);
  }

  return record;
}

// MEDICAL DOCUMENTS
export async function getMedicalDocuments(patientId: string) {
  await connectDB();
  return await MedicalDocument.find({ patientId })
    .populate("uploadedBy", "name role")
    .sort({ createdAt: -1 })
    .lean();
}

/**
 * "Who viewed my records": the doctors who opened this patient's records,
 * newest first. Repeat views within 15 minutes are one row (see
 * logRecordAccess). Rows are deleted after a year.
 */
export async function getRecordAccessLog(patientId: string) {
  await connectDB();
  return RecordAccessLog.find({ patientId, viewerRole: "doctor" })
    .sort({ createdAt: -1 })
    .limit(100)
    .populate("viewerId", "name")
    .populate("clinicId", "name")
    .select("viewerId clinicId resource createdAt")
    .lean();
}
