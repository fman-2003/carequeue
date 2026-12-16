import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError } from "@/lib/security/errors";
import { markUpdatesRead } from "@/lib/services/notification.service";

/** PATCH /api/notifications/read: marks every update as read (opening the Updates tab). */
export async function PATCH(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const limited = enforceRateLimit(req, "notifications-read", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    return NextResponse.json({ marked: await markUpdatesRead(payload.userId) });
  } catch (err) {
    return handleServiceError("notifications/read PATCH", err, 500);
  }
}
