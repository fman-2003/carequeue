import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate } from "@/lib/auth/middleware";
import { ANALYTICS_RANGES, getAnalytics, type AnalyticsRange } from "@/lib/services/analytics.service";
import { handleServiceError } from "@/lib/security/errors";

const querySchema = z.object({
  range: z.enum(Object.keys(ANALYTICS_RANGES) as [AnalyticsRange, ...AnalyticsRange[]]).default("30d"),
});

/**
 * GET /api/analytics?range=7d|30d|90d
 * Dashboard figures for the caller's role, scoped by the session: a clinic
 * for admins, the doctor's own bookings, or the patient's own.
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const parsed = querySchema.safeParse(Object.fromEntries(req.nextUrl.searchParams));
  if (!parsed.success) {
    return NextResponse.json({ error: "range must be 7d, 30d or 90d" }, { status: 400 });
  }

  try {
    return NextResponse.json(await getAnalytics(payload, parsed.data.range));
  } catch (err) {
    return handleServiceError("analytics GET", err, 500);
  }
}
