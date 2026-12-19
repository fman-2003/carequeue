import { NextRequest, NextResponse } from "next/server";
import { enforceRateLimit } from "@/lib/security/rateLimit";
import { safeCompare } from "@/lib/security/secrets";
import {
  parseWebhook,
  verifyMetaSignature,
} from "@/lib/notifications/whatsapp-webhook";
import { webhookSettings } from "@/lib/notifications/whatsapp";
import { handleWhatsAppEvents } from "@/lib/services/webhook.service";
import { sweepSoon } from "@/lib/services/sweep.service";
import { runInBackground } from "@/lib/utils/background";

/**
 * Meta's WhatsApp Cloud API calls this URL with messages people send us,
 * button taps, and delivery news about messages we sent.
 */

/** Meta's calls are small. Anything bigger is refused. */
const MAX_BODY_BYTES = 256 * 1024;
/** Meta sends a number; anything else is refused, so nothing odd is echoed back. */
const CHALLENGE = /^[A-Za-z0-9_-]{1,200}$/;

/**
 * Meta's one-time check that we own this URL: it sends back the verify
 * token we typed in the Meta dashboard, and we answer with its challenge.
 */
export function GET(req: NextRequest) {
  const params = req.nextUrl.searchParams;
  const token = webhookSettings().verifyToken;
  const challenge = params.get("hub.challenge") ?? "";

  if (
    token &&
    params.get("hub.mode") === "subscribe" &&
    safeCompare(params.get("hub.verify_token") ?? "", token) &&
    CHALLENGE.test(challenge)
  ) {
    return new NextResponse(challenge, {
      status: 200,
      headers: {
        "Content-Type": "text/plain",
        "X-Content-Type-Options": "nosniff",
      },
    });
  }
  return new NextResponse("Forbidden", { status: 403 });
}

export async function POST(req: NextRequest) {
  // Bounds the work an unsigned caller can cause before the signature is checked.
  const limited = enforceRateLimit(req, "whatsapp-webhook", {
    limit: 600,
    windowMs: 60_000,
  });
  if (limited) return limited;

  // No secret, no way to tell Meta from anyone else: refuse in every environment.
  const { appSecret: secret, phoneNumberId } = webhookSettings();
  if (!secret) {
    console.error(
      "[webhooks/whatsapp] WHATSAPP_APP_SECRET is not set, so calls cannot be checked",
    );
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  // Meta always sends Content-Length. Without it (chunked), the whole body
  // would be read into memory before any check, so it is refused.
  const length = Number(req.headers.get("content-length") ?? NaN);
  if (!Number.isFinite(length)) {
    return NextResponse.json({ error: "Length required" }, { status: 411 });
  }
  if (length > MAX_BODY_BYTES) {
    return NextResponse.json({ error: "Too large" }, { status: 413 });
  }
  // The exact bytes Meta signed: parsing first and signing the re-written JSON would not match.
  const raw = Buffer.from(await req.arrayBuffer());
  if (raw.length > MAX_BODY_BYTES)
    return NextResponse.json({ error: "Too large" }, { status: 413 });

  if (
    !verifyMetaSignature(raw, req.headers.get("x-hub-signature-256"), secret)
  ) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 403 });
  }

  let body: unknown;
  try {
    body = JSON.parse(raw.toString("utf8"));
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const events = parseWebhook(body, phoneNumberId);
  // Answer at once and work after: Meta retries a slow or failed call for
  // days. Repeats are skipped by message id (webhook.service).
  if (events.length)
    runInBackground("whatsapp-webhook", () => handleWhatsAppEvents(events));
  sweepSoon();
  return NextResponse.json({ ok: true });
}
