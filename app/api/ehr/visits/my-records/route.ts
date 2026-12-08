import { NextRequest, NextResponse } from "next/server";
import { authenticate, requireRole } from "@/lib/auth/middleware";
import { getVisitRecords } from "@/lib/services/ehr.service";
import { handleServiceError } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    // Scoped to the caller's own id from the verified session.
    const records = await getVisitRecords(payload.userId, { withNotes: false });
    return NextResponse.json({ records });
  } catch (err) {
    return handleServiceError("ehr/visits/my-records GET", err, 500);
  }
}
