import mongoose, { Schema, Document } from "mongoose";

import { TRANSFER_REASONS, type TransferReason } from "@/lib/constants";

export { TRANSFER_REASONS, type TransferReason };

/**
 * One row per clinic change by a patient. This is the record the
 * "2 changes a year" rule counts, and an audit trail of who consented to
 * share their records with which clinic, and when.
 */
export interface IClinicTransfer extends Document {
  patientId: mongoose.Types.ObjectId;
  fromClinicId: mongoose.Types.ObjectId;
  toClinicId: mongoose.Types.ObjectId;
  reason: TransferReason;
  note?: string;
  consentAt: Date;
  cancelledAppointmentIds: mongoose.Types.ObjectId[];
  createdAt: Date;
}

const ClinicTransferSchema = new Schema<IClinicTransfer>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    fromClinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
    toClinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
    reason: { type: String, enum: TRANSFER_REASONS, required: true },
    note: { type: String, trim: true, maxlength: 300 },
    consentAt: { type: Date, required: true },
    cancelledAppointmentIds: [{ type: Schema.Types.ObjectId, ref: "Appointment" }],
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

ClinicTransferSchema.index({ patientId: 1, createdAt: -1 });
ClinicTransferSchema.index({ fromClinicId: 1, createdAt: -1 });
ClinicTransferSchema.index({ toClinicId: 1, createdAt: -1 });

export default mongoose.models.ClinicTransfer ||
  mongoose.model<IClinicTransfer>("ClinicTransfer", ClinicTransferSchema);
