import { NextRequest, NextResponse } from "next/server";
import { sendVisitReminders } from "@/lib/services/reminder.service";
import { rejectUnlessCron } from "@/lib/security/cron";
import { handleRouteError } from "@/lib/security/errors";

// The service stops itself at 45 seconds; this is the ceiling.
export const maxDuration = 60;

/**
 * Daily at 17:00 UTC (6 pm in Lagos; on Vercel's Hobby plan it may run
 * any time in that hour). Reminds every patient with a confirmed visit
 * tomorrow, on WhatsApp and in the app.
 */
export async function GET(req: NextRequest) {
  const denied = rejectUnlessCron(req, "visit-reminders");
  if (denied) return denied;

  try {
    const result = await sendVisitReminders();
    console.log(`[cron/visit-reminders] ${result.day}: sent ${result.sent}, left ${result.left}`);
    return NextResponse.json(result);
  } catch (err) {
    return handleRouteError("cron/visit-reminders", err);
  }
}
