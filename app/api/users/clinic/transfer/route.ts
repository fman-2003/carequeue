import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { signToken } from "@/lib/auth/jwt";
import { setSessionCookie } from "@/lib/auth/session";
import { clinicTransferSchema } from "@/lib/validations/clinic-transfer.schema";
import { getTransferStatus, transferClinic } from "@/lib/services/clinic-transfer.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";

/** GET: may this patient change clinic now, and what would be cancelled. */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    return NextResponse.json(await getTransferStatus(payload.userId));
  } catch (err) {
    return handleServiceError("users/clinic/transfer GET", err, 500);
  }
}

/** POST: change clinic. See clinic-transfer.service for every rule. */
export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "clinic-transfer", RATE_LIMITS.clinicTransfer, payload.userId);
  if (limited) return limited;

  try {
    const parsed = clinicTransferSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
        { status: 400 },
      );
    }

    const result = await transferClinic(payload.userId, parsed.data);

    // The clinic is a claim in the session token, so the cookie is
    // re-issued with the new one.
    const token = signToken({
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
      clinicId: parsed.data.toClinicId,
      sv: payload.sv,
    });
    return setSessionCookie(NextResponse.json(result), token);
  } catch (err) {
    return handleServiceError("users/clinic/transfer POST", err, 400);
  }
}
