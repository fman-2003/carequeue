import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import {
  authenticate,
  assertSameOrigin,
  requireRole,
  badRequest,
  notFound,
} from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import Clinic from "@/lib/models/Clinic";
import InviteCode from "@/lib/models/InviteCode";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError } from "@/lib/security/errors";

/**
 * Invite codes let a doctor join a clinic. A doctor code is effectively
 * read access to every patient record there, so codes are random
 * (96 bits), single use (claimed atomically at signup) and expire after
 * 7 days. MongoDB's TTL index deletes expired unused codes.
 */
const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_OPEN_CODES = 10;

const codeSchema = z.string().trim().max(64).regex(/^CQ-[A-Za-z0-9_-]+$/);

/** The clinic this admin owns, read from the DB rather than the token. */
async function adminClinicId(adminId: string) {
  await connectDB();
  const clinic = await Clinic.findOne({ adminId }).select("_id").lean<{ _id: unknown }>();
  return clinic?._id ?? null;
}

export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["admin"]);
  if (roleError) return roleError;

  const limited = enforceRateLimit(req, "invite", RATE_LIMITS.invite, payload.userId);
  if (limited) return limited;

  try {
    const clinicId = await adminClinicId(payload.userId);
    if (!clinicId) return notFound("Clinic not found. Create your clinic first.");

    // A cap on open codes, so a stolen admin session cannot mint
    // thousands of credentials.
    const open = await InviteCode.countDocuments({ clinicId, usedBy: null, expiresAt: { $gt: new Date() } });
    if (open >= MAX_OPEN_CODES) {
      return badRequest(`You already have ${MAX_OPEN_CODES} open codes. Revoke one first.`);
    }

    const invite = await InviteCode.create({
      code: "CQ-" + crypto.randomBytes(12).toString("hex").toUpperCase(),
      clinicId,
      role: "doctor",
      createdBy: payload.userId,
      expiresAt: new Date(Date.now() + INVITE_TTL_MS),
    });

    return NextResponse.json({ code: invite.code, role: invite.role, expiresAt: invite.expiresAt }, { status: 201 });
  } catch (err) {
    return handleServiceError("clinics/invite POST", err, 500);
  }
}

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["admin"]);
  if (roleError) return roleError;

  try {
    const clinicId = await adminClinicId(payload.userId);
    if (!clinicId) return NextResponse.json({ codes: [] });

    const codes = await InviteCode.find({ clinicId })
      .sort({ createdAt: -1 })
      .limit(50)
      .populate("usedBy", "name")
      .select("code role expiresAt usedBy usedAt createdAt")
      .lean<
        { code: string; role: string; expiresAt: Date | null; usedBy: { name: string } | null; usedAt: Date | null; createdAt: Date }[]
      >();

    return NextResponse.json({
      codes: codes.map((c) => ({ ...c, isUsed: Boolean(c.usedBy) })),
    });
  } catch (err) {
    return handleServiceError("clinics/invite GET", err, 500);
  }
}

/** Revokes an unused code: DELETE /api/clinics/invite?code=CQ-... */
export async function DELETE(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["admin"]);
  if (roleError) return roleError;

  const code = codeSchema.safeParse(req.nextUrl.searchParams.get("code"));
  if (!code.success) return badRequest("Invalid code");

  try {
    const clinicId = await adminClinicId(payload.userId);
    // Scoped to this admin's clinic and to unused codes only.
    const result = await InviteCode.deleteOne({ code: code.data, clinicId, usedBy: null });
    if (!clinicId || result.deletedCount === 0) return notFound("Code not found");
    return NextResponse.json({ ok: true });
  } catch (err) {
    return handleServiceError("clinics/invite DELETE", err, 500);
  }
}
