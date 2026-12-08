import { NextRequest, NextResponse } from "next/server";
import { authenticate } from "@/lib/auth/middleware";
import { loadSessionUser } from "@/lib/auth/currentUser";
import { handleRouteError } from "@/lib/security/errors";

/**
 * The small amount of session state the UI needs (display name, role,
 * whether a clinic is attached). The server reads its own verified session
 * and returns just these fields; the token itself never reaches JavaScript.
 */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  try {
    const user = await loadSessionUser(payload.userId);
    // The account was deleted while a valid token was still in flight.
    if (!user) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    return NextResponse.json({ user }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleRouteError("auth/session", error);
  }
}
