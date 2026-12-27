import { NextRequest, NextResponse } from "next/server";
import { cleanUpWaitlist } from "@/lib/services/waitlist.service";
import { expireDoctorRequests } from "@/lib/services/doctor-request.service";
import { rejectUnlessCron } from "@/lib/security/cron";
import { handleRouteError } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  const denied = rejectUnlessCron(req, "cleanup-waitlist");
  if (denied) return denied;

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
