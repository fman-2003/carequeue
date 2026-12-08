import { after, NextRequest, NextResponse } from "next/server";
import { forgotPasswordSchema } from "@/lib/validations/auth.schema";
import { requestPasswordReset } from "@/lib/services/passwordReset.service";
import { assertSameOrigin } from "@/lib/auth/middleware";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleRouteError, readJson } from "@/lib/security/errors";

/** The one answer for every valid request, so nobody can test which emails have an account. */
const SENT = "If an account uses that email, we have sent it a link to reset the password.";

export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const ipLimited = enforceRateLimit(req, "reset:ip", RATE_LIMITS.resetRequest);
  if (ipLimited) return ipLimited;

  try {
    const parsed = forgotPasswordSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json({ error: "Enter a valid email address" }, { status: 422 });
    }
    const { email } = parsed.data;

    const emailLimited = enforceRateLimit(req, "reset:email", RATE_LIMITS.resetEmail, email);
    if (emailLimited) return emailLimited;

    // The account lookup and the email run after the reply is sent
    // (Next's `after`), so the reply takes the same time whether or not
    // the account exists.
    after(() =>
      requestPasswordReset(email).catch((err) =>
        console.error("[auth/forgot-password]", err instanceof Error ? err.message : err),
      ),
    );

    return NextResponse.json({ message: SENT });
  } catch (err) {
    return handleRouteError("auth/forgot-password", err);
  }
}
