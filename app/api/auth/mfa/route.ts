import { NextRequest, NextResponse } from "next/server";
import { guardCodeRequest, readCode, readMfaStep } from "@/lib/auth/mfaStep";
import { clearMfaCookie, setSessionCookie } from "@/lib/auth/session";
import { handleServiceError } from "@/lib/security/errors";
import { checkCode, finishSignIn, mfaStatus } from "@/lib/services/mfa.service";

/** Which code step this browser is on: set up the app first, or enter a code. */
export async function GET(req: NextRequest) {
  const { step, error } = readMfaStep(req);
  if (error) return error;
  try {
    const { enabledAt } = await mfaStatus(step.userId);
    return NextResponse.json({ step: enabledAt ? "verify" : "setup" });
  } catch (err) {
    return handleServiceError("auth/mfa", err, 401);
  }
}

/** The second sign-in step: a code from the app, or a backup code. */
export async function POST(req: NextRequest) {
  const { step, error } = readMfaStep(req);
  if (error) return error;
  const blocked = guardCodeRequest(req, step.userId);
  if (blocked) return blocked;

  try {
    const { body, error: invalid } = await readCode(req);
    if (invalid) return invalid;
    const result = await checkCode(step.userId, body.code);
    const token = await finishSignIn(step.userId, step.sv);
    return clearMfaCookie(setSessionCookie(NextResponse.json(result), token));
  } catch (err) {
    return handleServiceError("auth/mfa", err, 401);
  }
}
