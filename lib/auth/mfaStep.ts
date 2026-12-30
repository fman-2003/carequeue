import { NextRequest, NextResponse } from "next/server";
import type { z } from "zod";
import { verifyMfaToken } from "@/lib/auth/jwt";
import { assertSameOrigin } from "@/lib/auth/middleware";
import { MFA_COOKIE } from "@/lib/auth/session";
import { readJson } from "@/lib/security/errors";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { mfaCodeSchema } from "@/lib/validations/auth.schema";

/** Shared by the two-step sign-in routes and the settings routes. */

type Step = { userId: string; sv: number };
const expired = () => NextResponse.json({ error: "Your sign-in has expired. Please sign in again." }, { status: 401 });

/** The user part-way through sign-in (password done, code not yet), from the code-step cookie. */
export function readMfaStep(req: NextRequest): { step: Step; error: null } | { step: null; error: NextResponse } {
  const token = req.cookies.get(MFA_COOKIE)?.value;
  if (!token) return { step: null, error: expired() };
  try {
    return { step: verifyMfaToken(token), error: null };
  } catch {
    return { step: null, error: expired() };
  }
}

/** Same-origin check, then a limit on code attempts per IP and per user. */
export function guardCodeRequest(req: NextRequest, userId: string) {
  return (
    assertSameOrigin(req) ??
    enforceRateLimit(req, "mfa:ip", RATE_LIMITS.mfa) ??
    enforceRateLimit(req, "mfa:user", RATE_LIMITS.mfa, userId)
  );
}

/** The validated JSON body, or a 422 response with the reasons. */
export async function readBody<T extends z.ZodType>(req: NextRequest, schema: T) {
  const parsed = schema.safeParse(await readJson(req));
  if (parsed.success) return { body: parsed.data as z.infer<T>, error: null };
  const error = NextResponse.json({ error: parsed.error.issues.map((issue) => issue.message).join(", ") }, { status: 422 });
  return { body: null, error };
}

/** A body with just a code. */
export const readCode = (req: NextRequest) => readBody(req, mfaCodeSchema);
