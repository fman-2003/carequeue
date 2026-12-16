import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate, assertSameOrigin, badRequest, isValidObjectId } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";
import { respondToNotification } from "@/lib/services/notification-actions";
import { DECLINE_REASON_KEYS, type DoctorDeclineReason } from "@/lib/constants";

type Params = { params: Promise<{ id: string }> };

const respondSchema = z.object({
  action: z.string().regex(/^[A-Z_]{2,20}$/, "Invalid action"),
  reason: z.enum(DECLINE_REASON_KEYS as [DoctorDeclineReason, ...DoctorDeclineReason[]]).optional(),
});

/**
 * POST /api/notifications/:id/respond { action, reason? }
 * Answers one of the caller's own notifications from the app: the same
 * path a WhatsApp button takes, so whichever comes second hears
 * "Already handled".
 */
export async function POST(req: NextRequest, { params }: Params) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { id } = await params;
  if (!isValidObjectId(id)) return badRequest("Invalid notification id");

  const limited = enforceRateLimit(req, "notification-respond", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    const parsed = respondSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((issue) => issue.message).join(", ") }, { status: 400 });
    }
    const { action, reason } = parsed.data;
    return NextResponse.json(await respondToNotification(payload.userId, id, action, { via: "app", reason }));
  } catch (err) {
    return handleServiceError("notifications/[id]/respond POST", err, 400);
  }
}
