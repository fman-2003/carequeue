import mongoose, { Schema, Document } from "mongoose";

export interface IClinic extends Document {
  name: string;
  address: string;
  phone: string;
  email: string;
  state: string;
  lga: string;
  openingTime: string;
  closingTime: string;
  slotDurationMinutes: number;
  workingDays: number[];
  adminId: mongoose.Types.ObjectId;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const ClinicSchema = new Schema<IClinic>(
  {
    name: { type: String, required: true, trim: true, maxlength: 100 },
    address: { type: String, required: true },
    phone: { type: String, required: true },
    email: { type: String, required: true, lowercase: true, trim: true, unique: true },
    state: { type: String, required: true },
    lga: { type: String, required: true },
    openingTime: { type: String, required: true, default: "08:00" },
    closingTime: { type: String, required: true, default: "17:00" },
    slotDurationMinutes: { type: Number, required: true, default: 30 },
    workingDays: { type: [Number], required: true, default: [1, 2, 3, 4, 5] },
    // One clinic per admin, enforced by the database as well as the route.
    adminId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },
    isActive: { type: Boolean, default: true },
  },
  { timestamps: true },
);

export default mongoose.models.Clinic ||
  mongoose.model<IClinic>("Clinic", ClinicSchema);
