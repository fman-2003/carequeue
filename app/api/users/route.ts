import { NextRequest, NextResponse } from "next/server";
import { authenticate, requireClinic } from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import { handleServiceError } from "@/lib/security/errors";
import { describeHours, type ClinicHours, type DoctorSchedule } from "@/lib/utils/schedule";

type DoctorRow = { _id: unknown; name: string; clinicId?: unknown; schedule?: DoctorSchedule | null };

/**
 * Directory of doctors (and, for staff, patients) within the caller's
 * own clinic. Used to populate the booking form. Each doctor comes with
 * their days and hours as text ("Mon, Wed · 09:00 to 12:00").
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  /**
   * This is the check that was missing. `User.find({ clinicId: undefined })`
   * is not "no users" — Mongoose strips undefined keys, leaving
   * `User.find({ role: "doctor" })`, which returns every doctor on the
   * platform. Since an admin account can be self-registered without a
   * clinic, that was a full directory dump for anyone who signed up.
   */
  const { clinicId, error: clinicError } = requireClinic(payload);
  if (clinicError) return clinicError;

  try {
    await connectDB();

    const [doctorRows, clinic] = await Promise.all([
      User.find({ clinicId, role: "doctor" }).select("_id name clinicId schedule").sort({ name: 1 }).lean<DoctorRow[]>(),
      Clinic.findById(clinicId).select("openingTime closingTime slotDurationMinutes workingDays").lean<ClinicHours>(),
    ]);
    const doctors = doctorRows.map((d) => ({
      _id: String(d._id),
      name: d.name,
      clinicId: d.clinicId ? String(d.clinicId) : null,
      hours: clinic ? describeHours(clinic, d.schedule) : null,
    }));

    if (payload.role === "patient") {
      const patient = await User.findOne({ _id: payload.userId, clinicId, role: "patient" }).select("_id name").lean<{ _id: unknown; name: string }>();
      return NextResponse.json({
        doctors,
        // A patient sees only themselves in the patient list.
        patient: patient ? [{ ...patient, _id: String(patient._id) }] : [],
      });
    }

    // A doctor books only their own patients and those with no preferred
    // doctor. An admin schedules for the whole clinic.
    const patientFilter =
      payload.role === "doctor"
        ? { clinicId, role: "patient", preferredDoctorId: { $in: [payload.userId, null] } }
        : { clinicId, role: "patient" };
    const patients = await User.find(patientFilter).select("_id name").sort({ name: 1 }).lean<{ _id: unknown; name: string }[]>();

    return NextResponse.json({
      doctors,
      patients: patients.map((p) => ({ ...p, _id: String(p._id) })),
    });
  } catch (err) {
    return handleServiceError("users GET", err, 500);
  }
}
