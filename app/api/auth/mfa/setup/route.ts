import { NextRequest, NextResponse } from "next/server";
import { guardCodeRequest, readMfaStep } from "@/lib/auth/mfaStep";
import { handleServiceError } from "@/lib/security/errors";
import { startSetup } from "@/lib/services/mfa.service";

/** First sign-in of a doctor or admin: a new QR code for their authenticator app. */
export async function POST(req: NextRequest) {
  const { step, error } = readMfaStep(req);
  if (error) return error;
  const blocked = guardCodeRequest(req, step.userId);
  if (blocked) return blocked;

  try {
    return NextResponse.json(await startSetup(step.userId, { firstTime: true }));
  } catch (err) {
    return handleServiceError("auth/mfa/setup", err, 400);
  }
}
