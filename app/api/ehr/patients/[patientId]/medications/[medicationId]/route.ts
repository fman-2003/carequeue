import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin, badRequest, isValidObjectId, requireRole } from "@/lib/auth/middleware";
import { resolvePatientAccess } from "@/lib/auth/access";
import { removeMedication } from "@/lib/services/ehr.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleRouteError } from "@/lib/security/errors";

type Params = { params: Promise<{ patientId: string; medicationId: string }> };

/**
 * DELETE /api/ehr/patients/:patientId/medications/:medicationId
 * A doctor removes one current medicine. Returns the whole list.
 */
export async function DELETE(req: NextRequest, { params }: Params) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "ehr-medications", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  const { patientId, medicationId } = await params;
  // Stops `{"$ne": null}`-style values before they reach the query.
  if (!isValidObjectId(medicationId)) return badRequest("Invalid medicine id");

  const access = await resolvePatientAccess(payload, patientId, "profile");
  if (access.error) return access.error;

  try {
    const currentMedications = await removeMedication(access.patientId, medicationId);
    return NextResponse.json({ currentMedications });
  } catch (err) {
    return handleRouteError("ehr/patients/[patientId]/medications/[medicationId] DELETE", err);
  }
}
