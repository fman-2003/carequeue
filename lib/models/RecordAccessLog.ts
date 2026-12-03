import mongoose, { Schema, Document } from "mongoose";

export const ACCESS_RESOURCES = ["profile", "visits", "documents", "chart"] as const;
export type AccessResource = (typeof ACCESS_RESOURCES)[number];

/**
 * One row each time a doctor (or the patient) opens clinical records.
 * Patients see this as "Who viewed my records". Rows are deleted after
 * a year by the TTL index.
 */
export interface IRecordAccessLog extends Document {
  viewerId: mongoose.Types.ObjectId;
  viewerRole: "doctor" | "patient";
  patientId: mongoose.Types.ObjectId;
  clinicId: mongoose.Types.ObjectId | null;
  resource: AccessResource;
  createdAt: Date;
}

const ONE_YEAR_SECONDS = 365 * 24 * 60 * 60;

const RecordAccessLogSchema = new Schema<IRecordAccessLog>(
  {
    viewerId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    viewerRole: { type: String, enum: ["doctor", "patient"], required: true },
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", default: null },
    resource: { type: String, enum: ACCESS_RESOURCES, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

RecordAccessLogSchema.index({ patientId: 1, createdAt: -1 });
RecordAccessLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: ONE_YEAR_SECONDS });

export default mongoose.models.RecordAccessLog ||
  mongoose.model<IRecordAccessLog>("RecordAccessLog", RecordAccessLogSchema);
