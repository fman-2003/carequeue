import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  requireRole,
  requireClinic,
} from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { handleServiceError } from "@/lib/security/errors";

const FIELDS = "_id name email phone createdAt";
/** A safety cap on each list. */
const MAX = 1000;

/**
 * A doctor's two patient lists:
 *   - patients: those who chose this doctor (accepted requests);
 *   - open: those who chose no doctor, whom every doctor at the clinic may see.
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor"]);
  if (roleError) return roleError;

  const { clinicId, error: clinicError } = requireClinic(payload);
  if (clinicError) return clinicError;

  try {
    await connectDB();

    // Both scoped to the doctor's clinic: a patient at another clinic who
    // names this doctor must not appear in their list.
    const [patients, open] = await Promise.all([
      User.find({ role: "patient", clinicId, preferredDoctorId: payload.userId }).select(FIELDS).sort({ name: 1 }).limit(MAX).lean(),
      User.find({ role: "patient", clinicId, preferredDoctorId: null }).select(FIELDS).sort({ name: 1 }).limit(MAX).lean(),
    ]);

    return NextResponse.json({ patients, open });
  } catch (err) {
    return handleServiceError("doctors/my-patients GET", err, 500);
  }
}
