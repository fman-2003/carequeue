import "server-only";
import { waId } from "@/lib/utils/phone";
import { oneLine } from "@/lib/utils/text";
import { TEMPLATE_LANGUAGE } from "@/lib/notifications/catalog";
import { graphVersion } from "@/lib/notifications/meta";

/**
 * Sends WhatsApp messages through Meta's WhatsApp Cloud API.
 *
 * Two kinds of message:
 *   - a template: text Meta approved ahead of time (see
 *     lib/notifications/catalog.ts and scripts/whatsapp-templates.ts).
 *     Needed for any chat we start, at any time;
 *   - free text or a list: only allowed within 24 hours of the person's
 *     last message to us. Used to answer their button taps.
 *
 * Nothing here throws. A failed send returns its error, so the caller can
 * save it on the notification. Phone numbers are never logged.
 */

/** `skipped`: sending is turned off, so nothing was tried. */
export type SendResult = { messageId: string | null; error: string | null; skipped?: boolean };
export type ListRow = { id: string; title: string; description?: string };

let warned = false;

/** Settings are read when sending, not at import, so a missing value never crashes the app. */
function config() {
  const token = process.env.WHATSAPP_ACCESS_TOKEN;
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  if (process.env.NOTIFICATIONS_DISABLED === "1" || !token || !phoneNumberId) {
    if (!warned) {
      warned = true;
      console.warn("[whatsapp] sending is off (NOTIFICATIONS_DISABLED=1 or WHATSAPP_* settings missing)");
    }
    return null;
  }
  return { token, url: `https://graph.facebook.com/${graphVersion()}/${phoneNumberId}/messages` };
}

/** True when messages can go out. */
export const whatsappEnabled = () => config() !== null;

/** The webhook's settings, read when used (see app/api/webhooks/whatsapp/route.ts). */
export function webhookSettings() {
  return {
    appSecret: process.env.WHATSAPP_APP_SECRET,
    verifyToken: process.env.WHATSAPP_VERIFY_TOKEN,
    phoneNumberId: process.env.WHATSAPP_PHONE_NUMBER_ID,
  };
}

async function send(to: string, message: Record<string, unknown>): Promise<SendResult> {
  const settings = config();
  if (!settings) return { messageId: null, error: null, skipped: true };

  try {
    const res = await fetch(settings.url, {
      method: "POST",
      headers: { Authorization: `Bearer ${settings.token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ messaging_product: "whatsapp", recipient_type: "individual", to: waId(to), ...message }),
      // A slow Meta must not hold up the work that sent the message.
      signal: AbortSignal.timeout(10_000),
    });
    // An error page may not be JSON; that must not throw.
    const data = (await res.json().catch(() => null)) as {
      messages?: { id?: string }[];
      error?: { code?: number; message?: string };
    } | null;

    if (!res.ok) {
      const error = `${data?.error?.code ?? res.status}: ${data?.error?.message ?? "send failed"}`.slice(0, 300);
      console.error("[whatsapp] send failed", error);
      return { messageId: null, error };
    }
    return { messageId: data?.messages?.[0]?.id ?? null, error: null };
  } catch (err) {
    const error = err instanceof Error && err.name === "TimeoutError" ? "timed out" : "network error";
    console.error("[whatsapp] send failed", error);
    return { messageId: null, error };
  }
}

/**
 * An approved template. `values` fill its named blanks; each button gets
 * its own payload, which WhatsApp sends back when the button is tapped.
 */
export function sendTemplate(to: string, name: string, values: Record<string, string>, buttonPayloads: string[] = []) {
  const parameters = Object.entries(values).map(([parameter_name, text]) => ({
    type: "text",
    parameter_name,
    // WhatsApp refuses line breaks and empty values inside a blank.
    text: oneLine(text, 200) || "-",
  }));
  return send(to, {
    type: "template",
    template: {
      name,
      language: { code: TEMPLATE_LANGUAGE },
      components: [
        ...(parameters.length ? [{ type: "body", parameters }] : []),
        ...buttonPayloads.map((payload, index) => ({
          type: "button",
          sub_type: "quick_reply",
          index: String(index),
          parameters: [{ type: "payload", payload }],
        })),
      ],
    },
  });
}

/** Plain text. Only inside the 24-hour window after the person's last message. */
export function sendText(to: string, text: string) {
  return send(to, { type: "text", text: { body: text.slice(0, 4096), preview_url: false } });
}

/** A list to pick one row from (at most 10). Only inside the 24-hour window. */
export function sendList(to: string, { body, button, rows }: { body: string; button: string; rows: ListRow[] }) {
  return send(to, {
    type: "interactive",
    interactive: {
      type: "list",
      body: { text: body.slice(0, 4096) },
      action: {
        button: button.slice(0, 20),
        sections: [
          {
            title: button.slice(0, 24),
            rows: rows.slice(0, 10).map((row) => ({
              id: row.id.slice(0, 200),
              title: row.title.slice(0, 24),
              ...(row.description && { description: row.description.slice(0, 72) }),
            })),
          },
        ],
      },
    },
  });
}
