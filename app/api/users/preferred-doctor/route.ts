import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticate, assertSameOrigin, requireRole } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";
import { getDoctorStatus, removeDoctor, requestDoctor } from "@/lib/services/doctor-request.service";
import { DOCTOR_REQUEST_DAYS } from "@/lib/constants";
import { doctorTitle } from "@/lib/utils/text";

/**
 * A patient's preferred doctor.
 *   GET    the doctor, a request still waiting, and the last answer
 *   POST   { doctorId } asks a doctor; they accept or decline
 *   DELETE "no preferred doctor": any doctor at the clinic can help
 * Withdrawing a waiting request: DELETE ./request.
 */

const requestSchema = z.object({
  doctorId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid doctor id"),
});

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    return NextResponse.json(await getDoctorStatus(payload.userId));
  } catch (err) {
    return handleServiceError("users/preferred-doctor GET", err, 500);
  }
}

export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "doctor-request", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    const parsed = requestSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues.map((issue) => issue.message).join(", ") }, { status: 400 });
    }

    const { doctorName } = await requestDoctor(payload.userId, parsed.data.doctorId);
    return NextResponse.json(
      {
        message: `Request sent to ${doctorTitle(doctorName)}. They have ${DOCTOR_REQUEST_DAYS} days to answer. Booking is paused until then.`,
      },
      { status: 201 },
    );
  } catch (err) {
    return handleServiceError("users/preferred-doctor POST", err, 400);
  }
}

export async function DELETE(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "doctor-request", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    return NextResponse.json(await removeDoctor(payload.userId));
  } catch (err) {
    return handleServiceError("users/preferred-doctor DELETE", err, 400);
  }
}
