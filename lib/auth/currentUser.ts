import "server-only";

import { cache } from "react";
import { cookies } from "next/headers";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { verifyToken } from "@/lib/auth/jwt";
import { SESSION_COOKIE } from "@/lib/auth/session";
import { currentSessionVersion } from "@/lib/auth/sessionVersion";
import type { SessionUser } from "@/lib/auth/types";

type UserRow = {
  _id: unknown;
  name: string;
  email: string;
  role: string;
  clinicId?: unknown;
  profilePicture?: string | null;
};

/**
 * The display fields of a signed-in user, read fresh from the database (a
 * role or clinic can change while a token is still valid). Null when the
 * account no longer exists.
 */
export async function loadSessionUser(userId: string): Promise<SessionUser | null> {
  await connectDB();
  const user = await User.findById(userId).select("_id name email role clinicId profilePicture").lean<UserRow>();
  if (!user) return null;
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    clinicId: user.clinicId ? String(user.clinicId) : null,
    // A public delivery URL for the avatar, not a credential.
    profilePicture: user.profilePicture ?? null,
  };
}

/**
 * The user behind the session cookie, for server components (the dashboard
 * layout). `cache` runs it once per request however many components ask.
 * This only decides what to render: every API route still checks the
 * cookie itself, because a layout is not re-run on every navigation.
 */
export const getCurrentUser = cache(async (): Promise<SessionUser | null> => {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { userId, sv } = verifyToken(token);
    // A session ended by a password reset or change counts as signed out.
    if ((await currentSessionVersion(userId)) !== sv) return null;
    return await loadSessionUser(userId);
  } catch {
    return null; // bad, expired or tampered token
  }
});

/**
 * True when the request carries a valid session cookie. It reads no
 * database: the public pages use it only to pick a nav label ("Dashboard"
 * or "Sign in"), and the dashboard checks the account properly.
 */
export async function hasSession(): Promise<boolean> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  if (!token) return false;
  try {
    verifyToken(token);
    return true;
  } catch {
    return false; // expired or tampered: show the signed-out nav
  }
}
