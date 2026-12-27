import jwt from "jsonwebtoken";
import { isStaff } from "@/lib/constants";

const JWT_SECRET = process.env.JWT_SECRET;
const JWT_EXPIRES_IN = process.env.JWT_EXPIRES_IN || "1d";
/** Doctors and admins see many patients' records, so their sessions are short. */
const STAFF_MAX_SECONDS = 8 * 60 * 60;

/**
 * The signing algorithm is pinned on both sides. Without this,
 * `jwt.verify` will honour whatever `alg` the *token* claims, which is
 * how "alg: none" and RS256->HS256 confusion attacks work.
 */
const ALGORITHM: jwt.Algorithm = "HS256";
const ISSUER = "carequeue";
const AUDIENCE = "carequeue-app";
/** A different audience for the code-step token, so it can never pass as a session. */
const MFA_AUDIENCE = "carequeue-mfa";
const MFA_STEP_SECONDS = 10 * 60;

/** Parses "1d" / "12h" / "30m" / "3600" into seconds. */
export function durationSeconds(value: string): number {
  const match = /^(\d+)\s*([smhd])?$/.exec(value.trim());
  if (!match) return 60 * 60 * 24; // fall back to one day
  const multiplier = { s: 1, m: 60, h: 3600, d: 86400 }[match[2] ?? "s"] ?? 1;
  return Number(match[1]) * multiplier;
}

/** How long a session lasts for this role: at most 8 hours for staff. */
export function sessionSeconds(role: string) {
  const base = durationSeconds(JWT_EXPIRES_IN);
  return isStaff(role) ? Math.min(base, STAFF_MAX_SECONDS) : base;
}

/**
 * A short secret is brute-forceable offline once an attacker holds any
 * token, and every token in this app carries a role claim. Fail loudly at
 * boot rather than silently signing weak tokens.
 */
if (!JWT_SECRET) {
  throw new Error("JWT_SECRET is not defined in the environment");
}

if (JWT_SECRET.length < 32) {
  throw new Error(
    "JWT_SECRET must be at least 32 characters. Generate one with: openssl rand -base64 48",
  );
}

const SECRET: jwt.Secret = JWT_SECRET;

export interface TokenPayload {
  userId: string;
  email: string;
  role: string;
  clinicId?: string;
  /** The user's session version when the token was made (lib/auth/sessionVersion.ts). */
  sv: number;
  /** True once the second sign-in step was passed. Required for doctors and admins. */
  mfa?: boolean;
}

// Sign to create new token with payload details
export function signToken(payload: TokenPayload): string {
  return jwt.sign(payload, SECRET, {
    algorithm: ALGORITHM,
    issuer: ISSUER,
    audience: AUDIENCE,
    expiresIn: sessionSeconds(payload.role),
  });
}

/**
 * A new session token after a change (clinic, email, session version).
 * Every other claim is kept, the MFA mark included, so a re-issue never
 * signs a doctor out or skips their second step.
 */
export const reissueToken = (payload: TokenPayload, changes: Partial<TokenPayload>) => signToken({ ...payload, ...changes });

/** Passed the password, not yet the code: good only for the code step, for 10 minutes. */
export function signMfaToken(user: { userId: string; sv: number }): string {
  return jwt.sign(user, SECRET, { algorithm: ALGORITHM, issuer: ISSUER, audience: MFA_AUDIENCE, expiresIn: MFA_STEP_SECONDS });
}

export function verifyMfaToken(token: string): { userId: string; sv: number } {
  const decoded = jwt.verify(token, SECRET, { algorithms: [ALGORITHM], issuer: ISSUER, audience: MFA_AUDIENCE }) as jwt.JwtPayload;
  if (typeof decoded.userId !== "string") throw new Error("Malformed token payload");
  return { userId: decoded.userId, sv: typeof decoded.sv === "number" ? decoded.sv : 0 };
}

export const MFA_TOKEN_SECONDS = MFA_STEP_SECONDS;

// Verify token and return payload if valid. Throws on any tampering,
// expiry, or issuer/audience mismatch.
export function verifyToken(token: string): TokenPayload {
  const decoded = jwt.verify(token, SECRET, {
    algorithms: [ALGORITHM],
    issuer: ISSUER,
    audience: AUDIENCE,
  }) as jwt.JwtPayload;

  // Defensive: never hand a half-formed session to a route handler.
  if (
    typeof decoded.userId !== "string" ||
    typeof decoded.email !== "string" ||
    typeof decoded.role !== "string"
  ) {
    throw new Error("Malformed token payload");
  }

  // A doctor's or admin's session must have passed the second step.
  // This also ends staff sessions made before two-step sign-in existed.
  if (isStaff(decoded.role) && decoded.mfa !== true) {
    throw new Error("Two-step sign-in required");
  }

  return {
    userId: decoded.userId,
    email: decoded.email,
    role: decoded.role,
    clinicId:
      typeof decoded.clinicId === "string" ? decoded.clinicId : undefined,
    // Tokens made before session versions existed count as version 0.
    sv: typeof decoded.sv === "number" ? decoded.sv : 0,
    ...(decoded.mfa === true && { mfa: true }),
  };
}
