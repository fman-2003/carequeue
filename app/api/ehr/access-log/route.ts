import { NextRequest, NextResponse } from "next/server";
import { authenticate, requireRole } from "@/lib/auth/middleware";
import { getRecordAccessLog } from "@/lib/services/ehr.service";
import { handleRouteError } from "@/lib/security/errors";

/** GET: the patient's own "who viewed my records" list. Patients only. */
export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["patient"]);
  if (roleError) return roleError;

  try {
    const views = await getRecordAccessLog(payload.userId);
    return NextResponse.json({ views });
  } catch (err) {
    return handleRouteError("ehr/access-log GET", err);
  }
}
