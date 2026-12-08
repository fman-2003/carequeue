import { after, NextRequest, NextResponse } from "next/server";
import { resetPasswordSchema } from "@/lib/validations/auth.schema";
import { resetPassword } from "@/lib/services/passwordReset.service";
import { sendEmail } from "@/lib/notifications/email";
import { passwordChangedEmail } from "@/lib/notifications/emailTemplates";
import { clearSessionCookie } from "@/lib/auth/session";
import { assertSameOrigin } from "@/lib/auth/middleware";
import { enforceRateLimit, resetRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleRouteError, readJson } from "@/lib/security/errors";

export async function POST(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const limited = enforceRateLimit(req, "reset:submit", RATE_LIMITS.resetSubmit);
  if (limited) return limited;

  try {
    const parsed = resetPasswordSchema.safeParse(await readJson(req));
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues.map((issue) => issue.message).join(", ") },
        { status: 422 },
      );
    }

    const user = await resetPassword(parsed.data.token, parsed.data.password);

    // Failed sign-ins before the reset must not lock the owner out of
    // signing in with the new password.
    resetRateLimit(`login:account:${user.email}`);

    // Tell the owner, in case it was not them.
    after(() => sendEmail(passwordChangedEmail(user.email, user.name)));

    // The person signs in again with the new password. Any old cookie in
    // this browser is cleared too (it no longer works anyway).
    return clearSessionCookie(NextResponse.json({ message: "Password updated" }));
  } catch (err) {
    return handleRouteError("auth/reset-password", err);
  }
}
