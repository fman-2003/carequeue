import { NextRequest, NextResponse } from "next/server";
import { safeCompare } from "@/lib/security/secrets";

/**
 * Vercel Cron calls a route with "Authorization: Bearer <CRON_SECRET>".
 * Returns a 401 response for anything else, or null when the call is real.
 *
 * Fails closed: with no CRON_SECRET set, the expected header would be the
 * literal "Bearer undefined", which anyone can send, so every call is
 * refused. The compare takes the same time however much of a guess is
 * right (see safeCompare).
 */
export function rejectUnlessCron(req: NextRequest, job: string): NextResponse | null {
  const expected = process.env.CRON_SECRET;
  if (!expected) {
    console.error(`[cron/${job}] CRON_SECRET is not configured`);
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!safeCompare(req.headers.get("authorization") ?? "", `Bearer ${expected}`)) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return null;
}
