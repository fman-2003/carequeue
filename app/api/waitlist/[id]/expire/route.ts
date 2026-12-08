import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  assertSameOrigin,
  isValidObjectId,
  badRequest,
  notFound,
} from "@/lib/auth/middleware";
import { expireOffer } from "@/lib/services/waitlist.service";
import { handleServiceError } from "@/lib/security/errors";

type Params = { params: Promise<{ id: string }> };

/**
 * The patient's own offer ran out: mark it expired and offer the slot to
 * the next person. expireOffer only matches the caller's own entry, only
 * while it is still open, and only once its window has passed, in one
 * conditional update, so two racing requests cannot offer one slot twice.
 */
export async function POST(req: NextRequest, { params }: Params) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { id } = await params;
  if (!isValidObjectId(id)) return badRequest("Invalid waitlist entry id");

  try {
    const expired = await expireOffer(id, payload.userId);
    if (!expired) return notFound("Offer not found, still open, or already processed");
    return NextResponse.json({ message: "Entry expired, next patient notified" });
  } catch (err) {
    return handleServiceError("waitlist/[id]/expire POST", err, 500);
  }
}
