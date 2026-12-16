import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  assertSameOrigin,
  requireRole,
  requireClinic,
} from "@/lib/auth/middleware";
import {
  createAppointmentSchema,
  listAppointmentsSchema,
} from "@/lib/validations/appointment.schema";
import {
  listAppointments,
  createAppointment,
} from "@/lib/services/appointment.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";

/**
 * GET /api/appointments?page=1&limit=15&status=pending&scope=upcoming&q=ade
 * Returns one page: { items, page, limit, total, totalPages }.
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  // Staff lists are clinic-scoped. Patients see their own bookings at
  // every clinic, so they may have no current clinic.
  if (payload.role !== "patient") {
    const { error: clinicError } = requireClinic(payload);
    if (clinicError) return clinicError;
  }

  const parsed = listAppointmentsSchema.safeParse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
      { status: 400 },
    );
  }

  try {
    const result = await listAppointments(payload, parsed.data);
    return NextResponse.json(result);
  } catch (err) {
    return handleServiceError("appointments GET", err, 500);
  }
}

export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["doctor", "patient"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(
    req,
    "appointment-create",
    RATE_LIMITS.write,
    payload.userId,
  );
  if (limited) return limited;

  try {
    const body = await readJson(req);
    const parsed = createAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
        { status: 422 },
      );
    }

    // The session, not the body, decides who may book for whom and at
    // which clinic — see createAppointment.
    const { appointment, doctorName } = await createAppointment(parsed.data, payload);
    return NextResponse.json({ appointment, doctorName }, { status: 201 });
  } catch (err) {
    return handleServiceError("appointments POST", err, 400);
  }
}
