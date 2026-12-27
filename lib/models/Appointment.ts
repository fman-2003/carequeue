import mongoose, { Schema, Document } from "mongoose";
import { slotTimes } from "@/lib/utils/time";
import { ACTIVE_STATUSES, APPOINTMENT_STATUSES, type AppointmentStatus } from "@/lib/constants";

export { ACTIVE_STATUSES, APPOINTMENT_STATUSES, type AppointmentStatus };

export interface IAppointment extends Document {
  patientId: mongoose.Types.ObjectId;
  clinicId: mongoose.Types.ObjectId;
  doctorId: mongoose.Types.ObjectId;
  /** Calendar day at UTC midnight. See lib/utils/time.ts. */
  date: Date;
  timeSlot: string;
  /** Real start and end time, worked out from date + timeSlot on save. */
  startsAt: Date;
  endsAt: Date;
  reason?: string;
  status: AppointmentStatus;
  noShowRisk?: number;
  reminderSent: boolean;
  createdAt: Date;
  updatedAt: Date;
}

const AppointmentSchema = new Schema<IAppointment>(
  {
    patientId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", required: true },
    doctorId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    date: { type: Date, required: true },
    timeSlot: { type: String, required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    reason: { type: String, trim: true, maxlength: 500 },
    status: { type: String, enum: APPOINTMENT_STATUSES, default: "pending" },
    noShowRisk: { type: Number, min: 0, max: 1 },
    /** Set when the evening-before reminder is claimed, so it goes out once (lib/services/reminder.service.ts). */
    reminderSent: { type: Boolean, default: false },
  },
  { timestamps: true },
);

// startsAt/endsAt always follow date + timeSlot, so callers never set them.
// "validate" runs before the required checks.
AppointmentSchema.pre("validate", function () {
  if (this.date && this.timeSlot && (this.isModified("date") || this.isModified("timeSlot") || !this.startsAt)) {
    const { startsAt, endsAt } = slotTimes(this.date, this.timeSlot);
    this.startsAt = startsAt;
    this.endsAt = endsAt;
  }
});

// Lists and analytics: per clinic, per doctor, per patient, by time.
// _id is the tie-breaker for bookings at the same time, so a page can be
// read straight off the index (no in-memory sort), in either direction.
AppointmentSchema.index({ clinicId: 1, startsAt: -1, _id: -1 });
AppointmentSchema.index({ doctorId: 1, startsAt: -1, _id: -1 });
AppointmentSchema.index({ patientId: 1, startsAt: -1, _id: -1 });
// Reminders: only confirmed visits still waiting for one, so the index stays small.
AppointmentSchema.index({ date: 1 }, { partialFilterExpression: { status: "confirmed", reminderSent: false } });

/**
 * Double-booking guards. A partial unique index only applies to documents
 * that match its filter, so cancelled or finished visits do not block a slot.
 *   1. A doctor cannot have two active bookings at the same start time.
 *   2. A patient cannot have two active bookings on the same day.
 * Two requests racing for one slot: the second insert fails with error 11000.
 */
const activeOnly = { partialFilterExpression: { status: { $in: ACTIVE_STATUSES } } };
AppointmentSchema.index({ doctorId: 1, startsAt: 1 }, { unique: true, name: "one_active_per_doctor_slot", ...activeOnly });
AppointmentSchema.index({ patientId: 1, date: 1 }, { unique: true, name: "one_active_per_patient_day", ...activeOnly });

export default mongoose.models.Appointment ||
  mongoose.model<IAppointment>("Appointment", AppointmentSchema);
