import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  assertSameOrigin,
  forbidden,
} from "@/lib/auth/middleware";
import { authorizeAppointment, isPatientAtClinic } from "@/lib/auth/access";
import { updateAppointmentSchema } from "@/lib/validations/appointment.schema";
import {
  getAppointmentForViewer,
  changeAppointmentStatus,
} from "@/lib/services/appointment.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";

type Params = { params: Promise<{ id: string }> };

export async function GET(req: NextRequest, { params }: Params) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { id } = await params;

  // Only the patient, the doctor, or the clinic's admin may read it.
  const { error: accessError } = await authorizeAppointment(payload, id);
  if (accessError) return accessError;

  try {
    const appointment = await getAppointmentForViewer(id, payload);
    return NextResponse.json({ appointment });
  } catch (err) {
    return handleServiceError("appointments/[id] GET", err, 404);
  }
}

/** PATCH { status } — the only change allowed. */
export async function PATCH(req: NextRequest, { params }: Params) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { id } = await params;

  // Checks that this is the caller's own appointment, not just any one.
  const { appointment, error: accessError } = await authorizeAppointment(payload, id);
  if (accessError) return accessError;

  if (payload.role === "admin") {
    return forbidden("Admins cannot modify appointments");
  }

  const limited = enforceRateLimit(req, "appointment-update", RATE_LIMITS.write, payload.userId);
  if (limited) return limited;

  try {
    const body = await readJson(req);
    const parsed = updateAppointmentSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
        { status: 400 },
      );
    }

    // A patient may cancel, nothing else. In particular not "completed",
    // which is what unlocks the clinical record for that visit.
    if (payload.role === "patient" && parsed.data.status !== "cancelled") {
      return forbidden("Patients can only cancel their own appointments");
    }

    // After a patient moves clinic, the old clinic can no longer act on them.
    if (payload.role === "doctor" && !(await isPatientAtClinic(appointment.patientId, payload.clinicId))) {
      return forbidden("This patient has moved to another clinic");
    }

    const updated = await changeAppointmentStatus(
      String(appointment._id),
      parsed.data.status,
      payload.role === "patient" ? "patient" : "doctor",
      { userId: payload.userId, via: "app" },
    );
    return NextResponse.json({ appointment: updated });
  } catch (err) {
    return handleServiceError("appointments/[id] PATCH", err, 400);
  }
}
