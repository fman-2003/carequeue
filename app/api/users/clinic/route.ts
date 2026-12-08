import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import {
  authenticate,
  assertSameOrigin,
  requireRole,
} from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import { signToken } from "@/lib/auth/jwt";
import { setSessionCookie } from "@/lib/auth/session";
import { handleServiceError, readJson } from "@/lib/security/errors";

const setClinicSchema = z.object({
  clinicId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid clinic id"),
});

/**
 * A patient picks their first clinic. Free, and not counted as a change.
 *
 * Only patients come here: a doctor's clinic comes from the invite code
 * and an admin's from creating the clinic, and neither ever changes.
 * Once a patient has a clinic, changing it goes through
 * /api/users/clinic/transfer and its rules.
 */
export async function PATCH(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    const parsed = setClinicSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
        { status: 400 },
      );
    }

    await connectDB();

    const clinic = await Clinic.exists({ _id: parsed.data.clinicId, isActive: true });
    if (!clinic) {
      return NextResponse.json({ error: "Clinic not found" }, { status: 404 });
    }

    // Only matches while the patient has no clinic, in one step, so two
    // quick requests cannot both set one.
    const set = await User.updateOne(
      { _id: payload.userId, role: "patient", clinicId: null },
      { $set: { clinicId: parsed.data.clinicId } },
    );
    if (set.modifiedCount === 0) {
      return NextResponse.json(
        { error: "You already have a clinic. Use Change clinic in Settings." },
        { status: 409 },
      );
    }

    // clinicId is a token claim used for authorization, so the session is
    // re-issued as an httpOnly cookie rather than returned to the client.
    const token = signToken({
      userId: payload.userId,
      email: payload.email,
      role: payload.role,
      clinicId: parsed.data.clinicId,
      sv: payload.sv,
    });

    return setSessionCookie(NextResponse.json({ clinicId: parsed.data.clinicId }), token);
  } catch (err) {
    return handleServiceError("users/clinic PATCH", err, 500);
  }
}
