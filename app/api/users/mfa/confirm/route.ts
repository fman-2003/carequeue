import { NextRequest, NextResponse } from "next/server";
import { reissueToken } from "@/lib/auth/jwt";
import { authenticate, requireRole } from "@/lib/auth/middleware";
import { guardCodeRequest, readCode } from "@/lib/auth/mfaStep";
import { setSessionCookie } from "@/lib/auth/session";
import { endAllSessions } from "@/lib/auth/sessionVersion";
import { STAFF_ROLES } from "@/lib/constants";
import { handleServiceError } from "@/lib/security/errors";
import { confirmSetup } from "@/lib/services/mfa.service";

/**
 * Settings: the first code from the new phone. The old phone stops
 * working, and every other device is signed out (like a password change).
 * This browser stays signed in.
 */
export async function POST(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;
  const denied = requireRole(payload.role, [...STAFF_ROLES]);
  if (denied) return denied;
  const blocked = guardCodeRequest(req, payload.userId);
  if (blocked) return blocked;

  try {
    const { body, error: invalid } = await readCode(req);
    if (invalid) return invalid;
    const backupCodes = await confirmSetup(payload.userId, body.code, { firstTime: false });
    const sv = await endAllSessions(payload.userId);
    return setSessionCookie(NextResponse.json({ backupCodes }), reissueToken(payload, { sv }));
  } catch (err) {
    return handleServiceError("users/mfa/confirm", err, 400);
  }
}
