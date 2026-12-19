import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  assertSameOrigin,
  requireRole,
} from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { resolvePatientAccess } from "@/lib/auth/access";
import { medicalProfileSchema } from "@/lib/validations/ehr.schema";
import {
  getMedicalProfile,
  upsertMedicalProfile,
} from "@/lib/services/ehr.service";
import { handleRouteError, readJson } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { searchParams } = new URL(req.url);

  // Ownership is proven here rather than inferred from the caller's role.
  const access = await resolvePatientAccess(
    payload,
    searchParams.get("patientId"),
    "profile",
  );
  if (access.error) return access.error;

  try {
    const profile = await getMedicalProfile(access.patientId);
    return NextResponse.json({ profile });
  } catch (err) {
    return handleRouteError("ehr/profile GET", err);
  }
}

/**
 * PATCH /api/ehr/profile: the patient saves their own health profile.
 * Patients only. Doctors read it, and change only the current medicines,
 * through /api/ehr/patients/:patientId/medications.
 */
export async function PATCH(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "ehr-profile", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    const body = (await readJson(req)) as Record<string, unknown>;

    const access = await resolvePatientAccess(payload, body?.patientId);
    if (access.error) return access.error;

    const parsed = medicalProfileSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    const profile = await upsertMedicalProfile(access.patientId, parsed.data);

    return NextResponse.json({ profile });
  } catch (err) {
    return handleRouteError("ehr/profile PATCH", err);
  }
}
