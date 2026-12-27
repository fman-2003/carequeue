import { NextRequest, NextResponse } from "next/server";
import { authenticate, requireRole } from "@/lib/auth/middleware";
import { guardCodeRequest, readBody } from "@/lib/auth/mfaStep";
import { STAFF_ROLES } from "@/lib/constants";
import { handleServiceError } from "@/lib/security/errors";
import { checkCode, mfaStatus, replaceBackupCodes, startSetup } from "@/lib/services/mfa.service";
import { mfaActionSchema } from "@/lib/validations/auth.schema";

/** Settings: when two-step sign-in was turned on, and how many backup codes are left. */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;
  const denied = requireRole(payload.role, [...STAFF_ROLES]);
  if (denied) return denied;
  try {
    return NextResponse.json(await mfaStatus(payload.userId));
  } catch (err) {
    return handleServiceError("users/mfa", err, 400);
  }
}

/**
 * Settings, after the current code is checked: new backup codes, or a QR
 * code for a new phone (finished in ./confirm).
 */
export async function POST(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;
  const denied = requireRole(payload.role, [...STAFF_ROLES]);
  if (denied) return denied;
  const blocked = guardCodeRequest(req, payload.userId);
  if (blocked) return blocked;

  try {
    const { body, error: invalid } = await readBody(req, mfaActionSchema);
    if (invalid) return invalid;
    await checkCode(payload.userId, body.code);
    if (body.action === "backup_codes") return NextResponse.json({ backupCodes: await replaceBackupCodes(payload.userId) });
    return NextResponse.json(await startSetup(payload.userId, { firstTime: false }));
  } catch (err) {
    return handleServiceError("users/mfa", err, 400);
  }
}
