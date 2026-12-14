import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import Appointment from "@/lib/models/Appointment";
import { AppError } from "@/lib/security/errors";
import { ACTIVE_STATUSES } from "@/lib/constants";
import { toYmd } from "@/lib/utils/time";
import {
  doctorSlots,
  doctorWorksOn,
  gridTimes,
  scheduleProblem,
  sortDays,
  type ClinicHours,
  type DoctorSchedule,
} from "@/lib/utils/schedule";

/**
 * A doctor's own working days and hours, inside the clinic's. Patients
 * who chose this doctor can only book inside them. No schedule means the
 * clinic's full days and hours.
 */

const CLINIC_HOURS = "openingTime closingTime slotDurationMinutes workingDays";

async function loadDoctor(doctorId: string) {
  await connectDB();
  const doctor = await User.findOne({ _id: doctorId, role: "doctor" })
    .select("clinicId schedule")
    .lean<{ clinicId?: unknown; schedule?: DoctorSchedule | null }>();
  if (!doctor?.clinicId) throw new AppError("Join a clinic first.", 409);
  const clinic = await Clinic.findById(doctor.clinicId).select(CLINIC_HOURS).lean<ClinicHours>();
  if (!clinic) throw new AppError("Clinic not found", 404);
  return { schedule: doctor.schedule ?? null, clinic };
}

/** The form's data: the saved hours, the clinic's, and the times allowed. */
export async function getSchedule(doctorId: string) {
  const { schedule, clinic } = await loadDoctor(doctorId);
  return {
    schedule,
    clinic,
    times: gridTimes(clinic),
    // The clinic may have changed its own hours since these were saved.
    problem: schedule ? scheduleProblem(clinic, schedule) : null,
  };
}

/**
 * Saves the hours (null: back to the clinic's). Bookings already made
 * outside the new hours stay booked; their count comes back so the
 * doctor can move or cancel them.
 */
export async function updateSchedule(doctorId: string, input: DoctorSchedule | null) {
  const { clinic } = await loadDoctor(doctorId);

  const schedule = input && { ...input, workingDays: sortDays([...new Set(input.workingDays)]) };
  if (schedule) {
    const problem = scheduleProblem(clinic, schedule);
    if (problem) throw new AppError(problem, 422);
  }
  await User.updateOne({ _id: doctorId, role: "doctor" }, { $set: { schedule } });

  const upcoming = await Appointment.find({ doctorId, status: { $in: ACTIVE_STATUSES }, startsAt: { $gte: new Date() } })
    .select("date timeSlot")
    .lean<{ date: Date; timeSlot: string }[]>();
  const slots = new Set(doctorSlots(clinic, schedule));
  const outsideBookings = upcoming.filter((a) => !slots.has(a.timeSlot) || !doctorWorksOn(toYmd(a.date), clinic, schedule)).length;

  return { schedule, outsideBookings };
}
