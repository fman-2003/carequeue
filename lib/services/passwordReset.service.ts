import crypto from "crypto";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { endAllSessions } from "@/lib/auth/sessionVersion";
import { AppError } from "@/lib/security/errors";
import { RESET_LINK_INVALID } from "@/lib/validations/auth.schema";
import { sendEmail } from "@/lib/notifications/email";
import { resetPasswordEmail } from "@/lib/notifications/emailTemplates";
import { RESET_LINK_MINUTES } from "@/lib/constants";

/*
 * Forgot password, following the OWASP Forgot Password Cheat Sheet:
 * - the link carries a long random token; only its SHA-256 hash is
 *   stored, so a database leak gives no working links;
 * - the link expires after 30 minutes and works once;
 * - a new request replaces any older link;
 * - a reset ends every session (lib/auth/sessionVersion.ts).
 */

export function hashToken(token: string) {
  return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * The site address for the link. It comes from config only: building it
 * from the request's Host header would let an attacker send real reset
 * emails that point to their own site ("reset poisoning").
 */
function appUrl() {
  const url = process.env.NEXT_PUBLIC_APP_URL?.replace(/\/+$/, "");
  if (!url) throw new Error("NEXT_PUBLIC_APP_URL is not set; cannot build a reset link");
  return url;
}

/**
 * Emails a reset link when an account uses this address, and does
 * nothing otherwise. The route answers the same either way.
 */
export async function requestPasswordReset(email: string) {
  const base = appUrl();
  await connectDB();
  const user = await User.findOne({ email }).select("_id name email").lean<{ _id: unknown; name: string; email: string }>();
  if (!user) return;

  const token = crypto.randomBytes(32).toString("base64url");
  await User.updateOne(
    { _id: user._id },
    { $set: { passwordResetHash: hashToken(token), passwordResetExpires: new Date(Date.now() + RESET_LINK_MINUTES * 60_000) } },
  );

  // The token goes after "#": browsers never send that part to a server,
  // so it stays out of server logs and Referer headers.
  await sendEmail(resetPasswordEmail(user.email, user.name, `${base}/reset-password#token=${token}`, RESET_LINK_MINUTES));
}

/** Sets a new password from a reset link, then signs out every device. */
export async function resetPassword(token: string, password: string) {
  await connectDB();

  // Find and use up the link in one atomic step, so two requests racing
  // with the same link cannot both succeed.
  const user = await User.findOneAndUpdate(
    { passwordResetHash: hashToken(token), passwordResetExpires: { $gt: new Date() } },
    { $unset: { passwordResetHash: 1, passwordResetExpires: 1 } },
  ).select("+password");
  if (!user) throw new AppError(RESET_LINK_INVALID, 400);

  // save(), not an update query, so the model's pre-save hook hashes it.
  user.password = password;
  await user.save();
  await endAllSessions(String(user._id));

  return { email: user.email as string, name: user.name as string };
}
