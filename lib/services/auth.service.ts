import bcrypt from "bcryptjs";
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import InviteCode from "@/lib/models/InviteCode";
import { signToken } from "@/lib/auth/jwt";
import { AppError } from "@/lib/security/errors";
import { SignupInput, LoginInput } from "@/lib/validations/auth.schema";
import { phoneVariants } from "@/lib/utils/phone";

/**
 * A pre-computed hash used to burn the same CPU time as a real password
 * comparison when the account does not exist. Without it, a missing
 * account returns noticeably faster than a wrong password, which turns
 * the login endpoint into a user-enumeration oracle.
 */
const DUMMY_HASH = bcrypt.hashSync("carequeue-timing-equaliser", 12);

/**
 * True when another account already has this number in any saved form
 * ("080...", "+234..."). The unique index only compares exact strings,
 * so it misses rows saved before phones were normalized.
 */
export async function isPhoneTaken(phone: string, exceptUserId?: string) {
  await connectDB();
  const filter: Record<string, unknown> = { phone: { $in: phoneVariants(phone) } };
  if (exceptUserId) filter._id = { $ne: exceptUserId };
  return Boolean(await User.exists(filter));
}

export async function signupUser(data: SignupInput) {
  await connectDB();
  // Checked before an invite code is claimed, so a refusal uses nothing up.
  if (data.phone && (await isPhoneTaken(data.phone))) {
    throw new AppError("Email or phone number already in use", 409);
  }

  // The id is made first so the invite code can be claimed for this exact
  // account before the account exists.
  const userId = new mongoose.Types.ObjectId();
  let claimed: { clinicId: mongoose.Types.ObjectId; expiresAt: Date | null } | null = null;

  if (data.role === "doctor") {
    if (!data.inviteCode) {
      throw new AppError(
        "Doctors need an invite code from their clinic admin. Contact your clinic admin to get one.",
        422,
      );
    }

    /**
     * Claim the code atomically: one update that only matches an unused,
     * unexpired code, and marks it used in the same step. Two signups
     * racing on one code cannot both win. Setting expiresAt to null keeps
     * the used code (the TTL index skips nulls) as a record of who joined.
     */
    const now = new Date();
    claimed = await InviteCode.findOneAndUpdate(
      { code: data.inviteCode, role: "doctor", usedBy: null, expiresAt: { $gt: now } },
      { $set: { usedBy: userId, usedAt: now, expiresAt: null } },
      { returnDocument: "before", projection: { clinicId: 1, expiresAt: 1 } },
    ).lean<{ clinicId: mongoose.Types.ObjectId; expiresAt: Date | null }>();

    // One message for "no such code", "used" and "expired", so the
    // endpoint does not confirm which codes exist.
    const clinicOk = claimed && (await Clinic.exists({ _id: claimed.clinicId, isActive: true }));
    if (!claimed || !clinicOk) {
      if (claimed) await releaseInviteCode(data.inviteCode, userId, claimed.expiresAt);
      throw new AppError("Invalid or already used invite code. Contact your clinic admin.", 422);
    }
  }

  try {
    const user = await User.create({
      _id: userId,
      name: data.name,
      email: data.email,
      password: data.password,
      phone: data.phone,
      // Explicit field list rather than a spread: a spread hands every
      // key in the request body to the model, so any field added to the
      // schema later (isVerified, clinicId...) becomes settable at signup.
      role: data.role,
      preferredLanguage: data.preferredLanguage,
      // A doctor's clinic comes only from the invite code, and never
      // changes after this. Admins get theirs when they create the clinic.
      clinicId: claimed?.clinicId ?? null,
    });

    const token = signToken({
      userId: user._id.toString(),
      email: user.email,
      role: user.role,
      clinicId: user.clinicId?.toString(),
      sv: user.sessionVersion ?? 0,
    });

    return {
      token,
      user: {
        id: user._id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        clinicId: user.clinicId?.toString() ?? null,
      },
    };
  } catch (err: unknown) {
    // Release the invite code if account creation failed, otherwise a
    // duplicate-email attempt permanently consumes a valid code.
    if (claimed && data.inviteCode) {
      await releaseInviteCode(data.inviteCode, userId, claimed.expiresAt).catch(() => undefined);
    }

    if (
      typeof err === "object" &&
      err !== null &&
      (err as { code?: number }).code === 11000
    ) {
      throw new AppError("Email or phone number already in use", 409);
    }

    throw err;
  }
}

/** Puts a claimed code back the way it was. */
function releaseInviteCode(code: string, userId: mongoose.Types.ObjectId, expiresAt: Date | null) {
  return InviteCode.updateOne(
    { code, usedBy: userId },
    { $set: { usedBy: null, usedAt: null, expiresAt } },
  );
}

export async function loginUser(data: LoginInput) {
  await connectDB();

  const user = await User.findOne({ email: data.email }).select("+password");

  if (!user) {
    // Compare against a throwaway hash so the response time matches the
    // "wrong password" path, then fail with the identical message.
    await bcrypt.compare(data.password, DUMMY_HASH);
    throw new AppError("Invalid email or password", 401);
  }

  const isMatch = await user.comparePassword(data.password);
  if (!isMatch) {
    throw new AppError("Invalid email or password", 401);
  }

  const token = signToken({
    userId: user._id.toString(),
    email: user.email,
    role: user.role,
    clinicId: user.clinicId?.toString(),
    sv: user.sessionVersion ?? 0,
  });

  return {
    token,
    user: {
      id: user._id.toString(),
      name: user.name,
      email: user.email,
      role: user.role,
      clinicId: user.clinicId?.toString() ?? null,
      // Seeds the app bar avatar on the first paint after login, before
      // the dashboard's own session fetch resolves.
      profilePicture: user.profilePicture ?? null,
    },
  };
}
