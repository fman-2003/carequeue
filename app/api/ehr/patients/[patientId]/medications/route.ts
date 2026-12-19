import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { resolvePatientAccess } from "@/lib/auth/access";
import { medicationSchema } from "@/lib/validations/ehr.schema";
import { addMedication } from "@/lib/services/ehr.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleRouteError, readJson } from "@/lib/security/errors";

type Params = { params: Promise<{ patientId: string }> };

/**
 * POST /api/ehr/patients/:patientId/medications
 * A doctor adds one current medicine to a patient they may see.
 * Body: { name, dosage, frequency }. Returns the whole list.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "ehr-medications", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  // Proves, live in the database, that this patient is one of the doctor's.
  const { patientId } = await params;
  const access = await resolvePatientAccess(payload, patientId, "profile");
  if (access.error) return access.error;

  try {
    const parsed = medicationSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Check the medicine details" }, { status: 400 });
    }

    const currentMedications = await addMedication(access.patientId, parsed.data);
    return NextResponse.json({ currentMedications }, { status: 201 });
  } catch (err) {
    return handleRouteError("ehr/patients/[patientId]/medications POST", err);
  }
}
