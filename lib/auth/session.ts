import { NextResponse } from "next/server";
import jwt from "jsonwebtoken";
import { durationSeconds, MFA_TOKEN_SECONDS } from "@/lib/auth/jwt";

/**
 * Session transport.
 *
 * The JWT lives in an httpOnly cookie, never in localStorage. A token in
 * localStorage is readable by any script on the page, so a single XSS bug
 * (or a compromised dependency) leaks a bearer token carrying a patient's
 * or clinician's role for its full lifetime. httpOnly keeps it out of
 * reach of JavaScript entirely.
 *
 * SameSite=Lax is what stops cross-site request forgery here: the browser
 * withholds the cookie on cross-site POST/PATCH/DELETE, so an attacker's
 * page cannot drive a state change with the victim's session. Top-level
 * GET navigations (the WhatsApp deep links this app sends) still work.
 * `assertSameOrigin` in lib/auth/middleware.ts backs this up.
 */
export const SESSION_COOKIE = "cq_session";
/** Between the password and the code. Sent only to the code-step routes. */
export const MFA_COOKIE = "cq_mfa";
const MFA_COOKIE_PATH = "/api/auth/mfa";

export const SESSION_MAX_AGE = durationSeconds(process.env.JWT_EXPIRES_IN || "1d");

const baseCookieOptions = {
  httpOnly: true,
  // Secure is dropped in development so the cookie still works over
  // plain http://localhost; every deployed environment gets it.
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
};

/**
 * Attaches the signed session token to a response as an httpOnly cookie.
 * The cookie lasts as long as the token (8 hours for staff, longer for
 * patients).
 */
export function setSessionCookie(res: NextResponse, token: string) {
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp;
  const maxAge = exp ? Math.max(0, exp - Math.floor(Date.now() / 1000)) : SESSION_MAX_AGE;
  res.cookies.set(SESSION_COOKIE, token, { ...baseCookieOptions, maxAge });
  return res;
}

/** The code-step token: httpOnly, strict, sent only to /api/auth/mfa, gone after 10 minutes. */
export function setMfaCookie(res: NextResponse, token: string) {
  res.cookies.set(MFA_COOKIE, token, { ...baseCookieOptions, sameSite: "strict", path: MFA_COOKIE_PATH, maxAge: MFA_TOKEN_SECONDS });
  return res;
}

export function clearMfaCookie(res: NextResponse) {
  res.cookies.set(MFA_COOKIE, "", { ...baseCookieOptions, sameSite: "strict", path: MFA_COOKIE_PATH, maxAge: 0 });
  return res;
}

/**
 * The response to a correct password. A patient gets the session cookie.
 * A doctor or admin gets only the code-step cookie, and any older session
 * cookie in this browser is removed.
 */
export function signInResponse(
  result: { token: string; user: unknown } | { mfa: "setup" | "verify"; mfaToken: string },
  status: number,
) {
  if ("mfaToken" in result) {
    return setMfaCookie(clearSessionCookie(NextResponse.json({ mfa: result.mfa }, { status })), result.mfaToken);
  }
  return setSessionCookie(NextResponse.json({ user: result.user }, { status }), result.token);
}

/** Expires the session cookie (logout, or after a credential change). */
export function clearSessionCookie(res: NextResponse) {
  res.cookies.set(SESSION_COOKIE, "", {
    ...baseCookieOptions,
    maxAge: 0,
  });
  return res;
}
