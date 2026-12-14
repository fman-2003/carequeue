import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/auth/middleware";
import { handleServiceError } from "@/lib/security/errors";
import { notificationCounts } from "@/lib/services/notification.service";
import { sweepSoon } from "@/lib/services/sweep.service";

/**
 * GET /api/notifications/summary: the bell's numbers, { open, unread }.
 * Every signed-in page asks for this about once a minute, so it also
 * starts the sweep that ends offers and requests whose time is up.
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  try {
    sweepSoon();
    return NextResponse.json(await notificationCounts(payload.userId));
  } catch (err) {
    return handleServiceError("notifications/summary GET", err, 500);
  }
}
