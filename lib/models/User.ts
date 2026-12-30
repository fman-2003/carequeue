/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose, { Schema, Document } from "mongoose";
import bcrypt from "bcryptjs";

import { LANGUAGES, ROLES, type Language, type UserRole } from "@/lib/constants";
import type { DoctorSchedule } from "@/lib/utils/schedule";

export { LANGUAGES, ROLES, type Language, type UserRole };

/**
 * The IUser interface is TypeScript telling you exactly
 * what shape a User document has. This gives you autocomplete
 * and type safety everywhere you use a User.
 */
export interface IUser extends Document {
  name: string;
  email: string;
  password: string;
  role: UserRole;
  clinicId?: mongoose.Types.ObjectId;
  preferredDoctorId?: mongoose.Types.ObjectId;
  profilePicture?: string;
  preferredLanguage: Language;
  phone?: string;
  /** Set by replying STOP on WhatsApp. App notifications still arrive. */
  whatsappOptOut: boolean;
  /**
   * Patients only. When the patient let Tunji (the AI assistant) read their
   * health records, for themselves or for their doctor. Null means no.
   */
  aiConsentAt?: Date | null;
  /** Doctors only. Empty means the clinic's full days and hours. */
  schedule?: DoctorSchedule | null;
  isVerified: boolean;
  sessionVersion: number;
  passwordResetHash?: string;
  passwordResetExpires?: Date;
  /** Two-step sign-in (doctors and admins). See lib/services/mfa.service.ts. */
  mfaSecret?: string | null;
  mfaPendingSecret?: string | null;
  mfaEnabledAt?: Date | null;
  mfaLastStep: number;
  mfaBackupCodes: string[];
  mfaFailures: number;
  mfaLockedUntil?: Date | null;
  createdAt: Date;
  updatedAt: Date;

  comparePassword(candidatePassword: string): Promise<boolean>;
}

const UserSchema = new Schema<IUser>(
  {
    name: { type: String, required: true, trim: true },
    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true,
    },
    password: { type: String, required: true, minlength: 6, select: false },
    role: {
      type: String,
      enum: ROLES,
      default: "patient",
    },
    // A doctor's or admin's clinic is set once and never changes. A
    // patient's can change, with limits (see clinic-transfer.service).
    clinicId: {
      type: Schema.Types.ObjectId,
      ref: "Clinic",
      default: null,
    },
    preferredDoctorId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    profilePicture: {
      type: String,
      default: null,
    },
    preferredLanguage: { type: String, enum: LANGUAGES, default: "en" },
    /**
     * Sparse, because a unique index counts missing values as a single
     * null: without it only one account in the whole system could exist
     * without a phone number, and every later phone-less signup would
     * fail with a duplicate key error.
     *
     * This field is also an authentication surface — the WhatsApp webhook
     * identifies a user purely by the number that messaged it — so it is
     * format-validated on both signup and profile update.
     */
    phone: { type: String, unique: true, sparse: true, trim: true },
    whatsappOptOut: { type: Boolean, default: false },
    aiConsentAt: { type: Date, default: null },
    /**
     * A doctor's own working days and hours, always inside the clinic's
     * (checked when saved, see /api/doctors/schedule). Patients can only
     * book a doctor inside these.
     */
    schedule: {
      type: new Schema(
        {
          workingDays: { type: [Number], required: true },
          startTime: { type: String, required: true },
          endTime: { type: String, required: true },
        },
        { _id: false },
      ),
      default: null,
    },
    isVerified: { type: Boolean, default: false },
    /**
     * Copied into every session token. Raising it (password reset or
     * change) ends every older session, because their tokens then carry
     * a lower number. See lib/auth/sessionVersion.ts.
     */
    sessionVersion: { type: Number, default: 0 },
    /**
     * A password reset link's token is never stored, only its SHA-256
     * hash, so a database leak cannot be turned into working links.
     * Cleared when the link is used; a new request replaces it.
     */
    passwordResetHash: { type: String, select: false, index: { sparse: true } },
    passwordResetExpires: { type: Date, select: false },
    /**
     * Two-step sign-in. The authenticator secret is stored encrypted
     * (lib/security/fieldEncryption.ts) and backup codes only as SHA-256
     * hashes. None of these leave the server.
     */
    mfaSecret: { type: String, default: null, select: false },
    /** A secret shown during setup, until the first code proves the app has it. */
    mfaPendingSecret: { type: String, default: null, select: false },
    mfaEnabledAt: { type: Date, default: null },
    /** The last time step used: a code from that step or earlier is refused, so no code works twice. */
    mfaLastStep: { type: Number, default: 0, select: false },
    mfaBackupCodes: { type: [String], default: [], select: false },
    /** Wrong codes in a row, and the lock they lead to. */
    mfaFailures: { type: Number, default: 0, select: false },
    mfaLockedUntil: { type: Date, default: null, select: false },
  },
  { timestamps: true },
);

/**
 * `select: false` on password keeps it out of ordinary reads, but a
 * `.select("+password")` or a lean query elsewhere can still surface it.
 * Strip it (and the mongoose version key) from anything serialised to
 * JSON as a last line of defence against leaking a hash in a response.
 */
UserSchema.set("toJSON", {
  transform: (_doc, ret) => {
    const plain = ret as unknown as Record<string, unknown>;
    delete plain.password;
    delete plain.passwordResetHash;
    delete plain.passwordResetExpires;
    for (const key of ["mfaSecret", "mfaPendingSecret", "mfaLastStep", "mfaBackupCodes", "mfaFailures", "mfaLockedUntil"]) delete plain[key];
    delete plain.__v;
    return plain;
  },
});

UserSchema.pre("save", async function () {
  if (!this.isModified("password")) return;
  try {
    this.password = await bcrypt.hash(this.password, 12);
  } catch (err: any) {
    throw new Error(`${err.message}:Password hashing failed`);
  }
});

UserSchema.methods.comparePassword = async function (
  candidatePassword: string,
) {
  return bcrypt.compare(candidatePassword, this.password);
};

export default mongoose.models.User ||
  mongoose.model<IUser>("User", UserSchema);
