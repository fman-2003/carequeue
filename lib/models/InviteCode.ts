import mongoose, { Schema, Document } from "mongoose";

/**
 * A single-use code an admin gives a doctor so they can join the clinic.
 *
 * These used to live in an array inside the clinic document, which grew
 * forever. Here each code is its own document, and the TTL index below
 * makes MongoDB delete an unused code once it expires.
 */
export interface IInviteCode extends Document {
  code: string;
  clinicId: mongoose.Types.ObjectId;
  role: "doctor";
  createdBy: mongoose.Types.ObjectId;
  expiresAt: Date | null;
  usedBy: mongoose.Types.ObjectId | null;
  usedAt: Date | null;
  createdAt: Date;
}

const InviteCodeSchema = new Schema<IInviteCode>(
  {
    code: { type: String, required: true, unique: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
    role: { type: String, enum: ["doctor"], default: "doctor" },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true },
    // Set to null once the code is used, so the TTL index keeps used codes
    // as a record of who joined.
    expiresAt: { type: Date, default: null },
    usedBy: { type: Schema.Types.ObjectId, ref: "User", default: null },
    usedAt: { type: Date, default: null },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

InviteCodeSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });
InviteCodeSchema.index({ clinicId: 1, createdAt: -1 });

export default mongoose.models.InviteCode ||
  mongoose.model<IInviteCode>("InviteCode", InviteCodeSchema);
