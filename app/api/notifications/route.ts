import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate } from "@/lib/auth/middleware";
import { handleServiceError } from "@/lib/security/errors";
import { listNotifications } from "@/lib/services/notification.service";

const querySchema = z.object({
  tab: z.enum(["action", "info"]).default("action"),
  page: z.coerce.number().int().min(1).max(500).default(1),
});

/**
 * GET /api/notifications?tab=action|info&page=1
 * One page of the caller's own notifications, newest first, with the
 * counts for both tabs and the server's clock (for the offer timers).
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: "tab must be action or info, and page a whole number" }, { status: 400 });
  }

  try {
    return NextResponse.json(await listNotifications(payload.userId, parsed.data.tab, parsed.data.page));
  } catch (err) {
    return handleServiceError("notifications GET", err, 500);
  }
}
