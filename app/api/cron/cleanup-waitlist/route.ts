import { NextRequest, NextResponse } from "next/server";
import { cleanUpWaitlist } from "@/lib/services/waitlist.service";
import { expireDoctorRequests } from "@/lib/services/doctor-request.service";
import { safeCompare } from "@/lib/security/secrets";
import { handleRouteError } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  /**
   * Vercel Cron authenticates with a shared secret.
   *
   * Two problems with the previous check. It interpolated the secret into
   * a template string, so if CRON_SECRET was unset the expected header
   * became the literal "Bearer undefined" — which anyone can send. And
   * `!==` on strings returns as soon as bytes differ, leaking the secret
   * a byte at a time to a patient attacker.
   */
  const expected = process.env.CRON_SECRET;

  if (!expected) {
    console.error("[cron/cleanup-waitlist] CRON_SECRET is not configured");
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const authHeader = req.headers.get("authorization") ?? "";

  if (!safeCompare(authHeader, `Bearer ${expected}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    // Expires offers past their 45 minutes (passing the slot on), and drops
    // entries whose own booking day has come. See waitlist.service.
    // Also ends doctor requests nobody answered in time.
    const [result, expiredRequests] = await Promise.all([cleanUpWaitlist(), expireDoctorRequests()]);
    console.log(
      `[cron/cleanup-waitlist] expired ${result.expired}, removed ${result.removed}, doctor requests expired ${expiredRequests}`,
    );
    return NextResponse.json({ message: "Cleanup complete", ...result, expiredRequests });
  } catch (err) {
    return handleRouteError("cron/cleanup-waitlist", err);
  }
}
