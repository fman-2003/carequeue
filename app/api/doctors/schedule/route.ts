import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";
import { getSchedule, updateSchedule } from "@/lib/services/schedule.service";

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

const scheduleSchema = z.object({
  schedule: z
    .object({
      workingDays: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day.").max(7),
      startTime: z.string().regex(TIME, "Invalid start time"),
      endTime: z.string().regex(TIME, "Invalid end time"),
    })
    .nullable(),
});

/** GET: the doctor's days and hours, with the clinic's. PATCH { schedule }: saves them (null: the clinic's). */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor"]);
  if (roleError) return roleError;

  try {
    return NextResponse.json(await getSchedule(payload.userId));
  } catch (err) {
    return handleServiceError("doctors/schedule GET", err, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "doctor-schedule", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    const parsed = scheduleSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((issue) => issue.message).join(", ") }, { status: 400 });
    }
    return NextResponse.json(await updateSchedule(payload.userId, parsed.data.schedule));
  } catch (err) {
    return handleServiceError("doctors/schedule PATCH", err, 400);
  }
}
