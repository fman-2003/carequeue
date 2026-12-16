import crypto from "crypto";
import { safeCompare } from "@/lib/security/secrets";

/**
 * Reading Meta's WhatsApp webhook safely. No database here, so these are
 * easy to test. The route checks the signature first, then turns the body
 * into a short list of events for webhook.service.ts.
 */


/**
 * Meta signs every call: the X-Hub-Signature-256 header is "sha256=" and
 * the HMAC-SHA256 of the raw body, keyed with the app secret. We sign the
 * same bytes and compare in constant time, so a forged call fails.
 */
export function verifyMetaSignature(
  rawBody: Buffer | string,
  header: string | null,
  secret: string | undefined,
) {
  if (!secret || !header?.startsWith("sha256=")) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");
  return safeCompare(header.slice("sha256=".length).toLowerCase(), expected);
}

/** A person wrote to us. `from` is their WhatsApp number, digits only. */
type FromPerson = { id: string; from: string };

export type InboundEvent =
  /** A tapped button or picked list row. `payload` is what we set when sending. */
  | (FromPerson & {
      kind: "reply";
      payload: string | null;
      label: string | null;
      contextId: string | null;
    })
  | (FromPerson & { kind: "text"; text: string })
  /** Pictures, voice notes, or taps WhatsApp could not pass on. */
  | (FromPerson & { kind: "other" })
  /** Delivery news about a message we sent. */
  | { kind: "status"; messageId: string; status: string; error: string | null };

export type MessageEvent = Exclude<InboundEvent, { kind: "status" }>;

type Obj = Record<string, unknown>;
const obj = (value: unknown): Obj =>
  value && typeof value === "object" && !Array.isArray(value)
    ? (value as Obj)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
/** A string cut to `max` characters, or null. Every value from the body is bounded. */
const text = (value: unknown, max: number) =>
  typeof value === "string" && value ? value.slice(0, max) : null;

function readMessage(raw: unknown): MessageEvent | null {
  const message = obj(raw);
  const id = text(message.id, 200);
  const from = text(message.from, 20)?.replace(/\D/g, "");
  if (!id || !from) return null;
  const contextId = text(obj(message.context).id, 200);

  switch (message.type) {
    case "button": {
      // A quick reply button on a template.
      const button = obj(message.button);
      return {
        kind: "reply",
        id,
        from,
        payload: text(button.payload, 200),
        label: text(button.text, 100),
        contextId,
      };
    }
    case "interactive": {
      // A list row or reply button on a message we sent in the chat.
      const interactive = obj(message.interactive);
      const picked = obj(
        interactive.type === "list_reply"
          ? interactive.list_reply
          : interactive.button_reply,
      );
      return {
        kind: "reply",
        id,
        from,
        payload: text(picked.id, 200),
        label: text(picked.title, 100),
        contextId,
      };
    }
    case "text":
      return {
        kind: "text",
        id,
        from,
        text: text(obj(message.text).body, 500) ?? "",
      };
    default:
      return { kind: "other", id, from };
  }
}

function readStatus(raw: unknown): InboundEvent | null {
  const status = obj(raw);
  const messageId = text(status.id, 200);
  const value = text(status.status, 20);
  if (!messageId || !value) return null;
  const first = obj(list(status.errors)[0]);
  const error =
    first.code != null
      ? `${String(first.code).slice(0, 10)} ${text(first.title, 120) ?? ""}`.trim()
      : null;
  return { kind: "status", messageId, status: value, error };
}

/**
 * The events in one webhook body, for our own number only. Anything not
 * shaped as Meta documents it is skipped, never trusted.
 */
export function parseWebhook(
  body: unknown,
  phoneNumberId: string | undefined,
): InboundEvent[] {
  const events: InboundEvent[] = [];
  const root = obj(body);
  if (root.object !== "whatsapp_business_account") return events;

  for (const entry of list(root.entry)) {
    for (const rawChange of list(obj(entry).changes)) {
      const change = obj(rawChange);
      if (change.field !== "messages") continue;
      const value = obj(change.value);
      // One Meta account can hold several numbers: only ours counts.
      if (
        !phoneNumberId ||
        obj(value.metadata).phone_number_id !== phoneNumberId
      )
        continue;

      for (const raw of list(value.messages)) {
        const event = readMessage(raw);
        if (event) events.push(event);
      }
      for (const raw of list(value.statuses)) {
        const event = readStatus(raw);
        if (event) events.push(event);
      }
    }
  }
  // No cap: the route already limits the body to 256 KB, and Meta does not
  // resend a call we answered 200, so a dropped event would be lost.
  return events;
}

/** A button payload we made: "<notification id>:<ACTION>" or, for a reason row, "<id>:<ACTION>:<reason>". */
const PAYLOAD = /^([0-9a-f]{24}):([A-Z_]{2,20})(?::([a-z_]{1,40}))?$/;

export function readPayload(payload: string | null) {
  const match = payload ? PAYLOAD.exec(payload) : null;
  return match
    ? { id: match[1], action: match[2], reason: match[3] ?? null }
    : null;
}
