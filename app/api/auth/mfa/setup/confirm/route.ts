import { NextRequest, NextResponse } from "next/server";
import { guardCodeRequest, readCode, readMfaStep } from "@/lib/auth/mfaStep";
import { clearMfaCookie, setSessionCookie } from "@/lib/auth/session";
import { handleServiceError } from "@/lib/security/errors";
import { confirmSetup, finishSignIn } from "@/lib/services/mfa.service";

/** The first code from the new app: turns two-step sign-in on and signs the user in. */
export async function POST(req: NextRequest) {
  const { step, error } = readMfaStep(req);
  if (error) return error;
  const blocked = guardCodeRequest(req, step.userId);
  if (blocked) return blocked;

  try {
    const { body, error: invalid } = await readCode(req);
    if (invalid) return invalid;
    const backupCodes = await confirmSetup(step.userId, body.code, { firstTime: true });
    const token = await finishSignIn(step.userId, step.sv);
    return clearMfaCookie(setSessionCookie(NextResponse.json({ backupCodes }), token));
  } catch (err) {
    return handleServiceError("auth/mfa/setup/confirm", err, 400);
  }
}
