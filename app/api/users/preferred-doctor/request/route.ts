import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError } from "@/lib/security/errors";
import { withdrawRequest } from "@/lib/services/doctor-request.service";

/** DELETE: the patient takes back a request still waiting for the doctor. */
export async function DELETE(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "doctor-request", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    return NextResponse.json(await withdrawRequest(payload.userId));
  } catch (err) {
    return handleServiceError("users/preferred-doctor/request DELETE", err, 400);
  }
}
