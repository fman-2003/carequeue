import mongoose, { Schema } from "mongoose";
import { DECLINE_REASON_KEYS, type DoctorDeclineReason } from "@/lib/constants";

/**
 * A patient asking a doctor to be their preferred doctor. The doctor
 * accepts or declines (with a reason); with no answer it expires. Only an
 * accepted request changes the patient's doctor.
 */

export const DOCTOR_REQUEST_STATUSES = ["pending", "accepted", "declined", "cancelled", "expired"] as const;
export type DoctorRequestStatus = (typeof DOCTOR_REQUEST_STATUSES)[number];

export interface IDoctorRequest {
  _id: mongoose.Types.ObjectId;
  patientId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  clinicId: mongoose.Types.ObjectId;
  /** The patient's doctor when they asked (null: none). */
  previousDoctorId?: mongoose.Types.ObjectId | null;
  status: DoctorRequestStatus;
  reason?: DoctorDeclineReason | null;
  expiresAt: Date;
  respondedAt?: Date | null;
  via?: "app" | "whatsapp" | "system" | null;
  createdAt: Date;
  updatedAt: Date;
}

const DoctorRequestSchema = new Schema<IDoctorRequest>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
    previousDoctorId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    status: { type: String, enum: DOCTOR_REQUEST_STATUSES, default: "pending" },
    reason: { type: String, enum: DECLINE_REASON_KEYS, default: null },
    expiresAt: { type: Date, required: true },
    respondedAt: { type: Date, default: null },
    via: { type: String, enum: ["app", "whatsapp", "system"], default: null },
  },
  { timestamps: true },
);

// One waiting request per patient. Two requests sent at once: the second fails with 11000.
DoctorRequestSchema.index(
  { patientId: 1 },
  { unique: true, name: "one_pending_per_patient", partialFilterExpression: { status: "pending" } },
);
// A patient's latest answers, newest first.
DoctorRequestSchema.index({ patientId: 1, createdAt: -1 });
// Finding requests whose time is up.
DoctorRequestSchema.index({ status: 1, expiresAt: 1 });

export default (mongoose.models.DoctorRequest as mongoose.Model<IDoctorRequest>) ||
  mongoose.model<IDoctorRequest>("DoctorRequest", DoctorRequestSchema);
