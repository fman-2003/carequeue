import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/auth/middleware";
import { resolvePatientAccess } from "@/lib/auth/access";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { handleServiceError } from "@/lib/security/errors";
import { getVisitRecords } from "@/lib/services/ehr.service";

type Params = { params: Promise<{ patientId: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { patientId } = await params;

  const access = await resolvePatientAccess(payload, patientId, "visits");
  if (access.error) return access.error;

  try {
    await connectDB();

    const [patient, records] = await Promise.all([
      // Only the fields the chart header needs — not the whole user
      // document, which carries the password hash field definition,
      // clinic linkage, and verification state.
      User.findById(access.patientId).select("name email phone").lean(),
      // Every clinic's records, with the doctor's and clinic's names for the chart.
      getVisitRecords(access.patientId),
    ]);

    return NextResponse.json({ records, patient });
  } catch (err) {
    return handleServiceError("ehr/patients/[patientId]/visits", err, 500);
  }
}
