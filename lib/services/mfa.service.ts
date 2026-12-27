import crypto from "node:crypto";
import QRCode from "qrcode";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { signToken } from "@/lib/auth/jwt";
import { endAllSessions } from "@/lib/auth/sessionVersion";
import { AppError } from "@/lib/security/errors";
import { decryptField, encryptField } from "@/lib/security/fieldEncryption";
import { matchStep, newSecret, otpauthUrl } from "@/lib/security/totp";

/*
 * Two-step sign-in for doctors and admins: a code from an authenticator
 * app, or one of 10 backup codes when the phone is not at hand.
 *
 * - The app secret is stored encrypted, backup codes only as SHA-256
 *   hashes (they are long random strings, so a fast hash is enough).
 * - A code works once: the time step of the last code used is saved, and
 *   only a newer one is accepted. A backup code is removed when used.
 * - 5 wrong codes in a row lock the second step for 15 minutes. The lock is
 *   in the database, so it holds across every server instance.
 */

const SECRET_FIELD = "mfaSecret";
const BACKUP_COUNT = 10;
/** 32 letters and digits without 0/O and 1/I. 256 is a multiple of 32, so each is equally likely. */
const BACKUP_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const MAX_FAILURES = 5;
const LOCK_MS = 15 * 60_000;
const MFA_FIELDS = "+mfaSecret +mfaPendingSecret +mfaLastStep +mfaBackupCodes +mfaLockedUntil";

type MfaUser = {
  _id: unknown;
  email: string;
  role: string;
  clinicId?: unknown;
  sessionVersion?: number;
  mfaEnabledAt?: Date | null;
  mfaSecret?: string | null;
  mfaPendingSecret?: string | null;
  mfaLastStep?: number;
  mfaBackupCodes?: string[];
  mfaLockedUntil?: Date | null;
};

const clean = (code: string) => code.replace(/[\s-]/g, "").toUpperCase();
const hashCode = (code: string) => crypto.createHash("sha256").update(clean(code)).digest("hex");

function newBackupCodes() {
  return Array.from({ length: BACKUP_COUNT }, () => {
    const chars = Array.from(crypto.randomBytes(8), (byte) => BACKUP_ALPHABET[byte % 32]).join("");
    return `${chars.slice(0, 4)}-${chars.slice(4)}`;
  });
}

async function loadUser(userId: string) {
  await connectDB();
  const user = await User.findById(userId).select(MFA_FIELDS).lean<MfaUser>();
  if (!user) throw new AppError("Your sign-in has expired. Please sign in again.", 401);
  return user;
}

function assertNotLocked(user: MfaUser) {
  const until = user.mfaLockedUntil?.getTime() ?? 0;
  if (until > Date.now()) {
    const minutes = Math.ceil((until - Date.now()) / 60_000);
    throw new AppError(`Too many wrong codes. Try again in ${minutes} minute${minutes === 1 ? "" : "s"}.`, 429);
  }
}

async function countFailure(userId: string) {
  const user = await User.findByIdAndUpdate(userId, { $inc: { mfaFailures: 1 } }, { returnDocument: "after" })
    .select("+mfaFailures")
    .lean<{ mfaFailures: number }>();
  if (user && user.mfaFailures >= MAX_FAILURES) {
    await User.updateOne({ _id: userId }, { $set: { mfaFailures: 0, mfaLockedUntil: new Date(Date.now() + LOCK_MS) } });
  }
}

const RIGHT_CODE = { mfaFailures: 0, mfaLockedUntil: null };

/** What the settings card shows. */
export async function mfaStatus(userId: string) {
  const user = await loadUser(userId);
  return { enabledAt: user.mfaEnabledAt ?? null, backupCodesLeft: user.mfaBackupCodes?.length ?? 0 };
}

/**
 * Makes a new app secret and returns it as a QR code (and as text, for
 * typing in by hand). It is only saved as "pending" until a code from the
 * app proves the app has it. `firstTime` is the sign-in setup: refused
 * once two-step sign-in is on, so a password alone can never add a phone.
 */
export async function startSetup(userId: string, { firstTime }: { firstTime: boolean }) {
  const user = await loadUser(userId);
  if (firstTime && user.mfaEnabledAt) throw new AppError("Two-step sign-in is already set up. Sign in with a code.", 409);
  const secret = newSecret();
  await User.updateOne({ _id: userId }, { $set: { mfaPendingSecret: encryptField(secret, SECRET_FIELD) } });
  const qr = await QRCode.toDataURL(otpauthUrl(secret, user.email), { margin: 1, width: 220 });
  return { qr, secret: secret.match(/.{1,4}/g)!.join(" ") };
}

/** Checks the first code from the new app, turns it on, and returns new backup codes. */
export async function confirmSetup(userId: string, code: string, { firstTime }: { firstTime: boolean }) {
  const user = await loadUser(userId);
  if (firstTime && user.mfaEnabledAt) throw new AppError("Two-step sign-in is already set up. Sign in with a code.", 409);
  if (!user.mfaPendingSecret) throw new AppError("Start again to get a new QR code.", 409);
  assertNotLocked(user);

  const step = matchStep(decryptField(user.mfaPendingSecret, SECRET_FIELD), clean(code));
  if (step === null) {
    await countFailure(userId);
    throw new AppError("That code is not right. Check that your phone's time is set automatically, then try the newest code.", 401);
  }

  const codes = newBackupCodes();
  // Only if the pending secret is still the one checked (no second setup ran in between).
  const done = await User.updateOne(
    { _id: userId, mfaPendingSecret: user.mfaPendingSecret },
    {
      $set: {
        mfaSecret: user.mfaPendingSecret,
        mfaPendingSecret: null,
        mfaEnabledAt: new Date(),
        mfaLastStep: step,
        mfaBackupCodes: codes.map(hashCode),
        ...RIGHT_CODE,
      },
    },
  );
  if (!done.modifiedCount) throw new AppError("Start again to get a new QR code.", 409);
  return codes;
}

/**
 * Checks a code from the app or a backup code. Each update below only
 * matches while the code is still unused, so two requests with one code
 * cannot both pass.
 */
export async function checkCode(userId: string, input: string) {
  const user = await loadUser(userId);
  if (!user.mfaEnabledAt || !user.mfaSecret) throw new AppError("Two-step sign-in is not set up yet.", 409);
  assertNotLocked(user);
  const code = clean(input);

  if (/^\d{6}$/.test(code)) {
    const step = matchStep(decryptField(user.mfaSecret, SECRET_FIELD), code);
    if (step !== null) {
      const used = await User.updateOne({ _id: userId, mfaLastStep: { $lt: step } }, { $set: { mfaLastStep: step, ...RIGHT_CODE } });
      if (used.modifiedCount) return { usedBackup: false, backupCodesLeft: user.mfaBackupCodes?.length ?? 0 };
    }
  } else if (/^[A-Z0-9]{8}$/.test(code)) {
    const hashed = hashCode(code);
    const used = await User.updateOne({ _id: userId, mfaBackupCodes: hashed }, { $pull: { mfaBackupCodes: hashed }, $set: RIGHT_CODE });
    if (used.modifiedCount) return { usedBackup: true, backupCodesLeft: (user.mfaBackupCodes?.length ?? 1) - 1 };
  }

  await countFailure(userId);
  throw new AppError("That code is not right, or it was just used. Wait for the next code and try again.", 401);
}

/** A new set of backup codes. The old ones stop working. */
export async function replaceBackupCodes(userId: string) {
  const codes = newBackupCodes();
  await User.updateOne({ _id: userId }, { $set: { mfaBackupCodes: codes.map(hashCode) } });
  return codes;
}

/**
 * The full session after the second step. The session version must still
 * match the one from the password step, so a password reset in between
 * cancels a half-finished sign-in.
 */
export async function finishSignIn(userId: string, sv: number) {
  const user = await loadUser(userId);
  if ((user.sessionVersion ?? 0) !== sv) throw new AppError("Your sign-in has expired. Please sign in again.", 401);
  return signToken({
    userId,
    email: user.email,
    role: user.role,
    clinicId: user.clinicId ? String(user.clinicId) : undefined,
    sv,
    mfa: true,
  });
}

/**
 * For a lost phone with no backup codes left (scripts/mfa-reset.ts). Signs
 * the user out everywhere; their next sign-in sets up a new app.
 */
export async function resetMfa(userId: string) {
  await connectDB();
  await User.updateOne(
    { _id: userId },
    { $set: { mfaSecret: null, mfaPendingSecret: null, mfaEnabledAt: null, mfaLastStep: 0, mfaBackupCodes: [], ...RIGHT_CODE } },
  );
  await endAllSessions(userId);
}
