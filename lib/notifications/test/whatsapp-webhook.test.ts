import crypto from "crypto";
import { describe, expect, it } from "vitest";
import { parseWebhook, readPayload, verifyMetaSignature } from "../whatsapp-webhook";

const SECRET = "test-app-secret";
const PHONE_ID = "1234567890";
const sign = (body: string, secret = SECRET) => `sha256=${crypto.createHmac("sha256", secret).update(body).digest("hex")}`;

/** A webhook body shaped as Meta sends it. */
function body(value: Record<string, unknown>, phoneNumberId = PHONE_ID) {
  return {
    object: "whatsapp_business_account",
    entry: [{ id: "waba", changes: [{ field: "messages", value: { metadata: { phone_number_id: phoneNumberId }, ...value } }] }],
  };
}

describe("verifyMetaSignature", () => {
  const raw = JSON.stringify(body({ messages: [] }));

  it("accepts the signature Meta makes", () => {
    expect(verifyMetaSignature(raw, sign(raw), SECRET)).toBe(true);
    expect(verifyMetaSignature(Buffer.from(raw), sign(raw), SECRET)).toBe(true);
  });

  it("accepts the hex in capitals", () => {
    expect(verifyMetaSignature(raw, `sha256=${sign(raw).slice(7).toUpperCase()}`, SECRET)).toBe(true);
  });

  it("refuses a changed body", () => {
    expect(verifyMetaSignature(raw.replace("messages", "massages"), sign(raw), SECRET)).toBe(false);
  });

  it("refuses another secret, a short signature, or a missing one", () => {
    expect(verifyMetaSignature(raw, sign(raw, "other-secret"), SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, "sha256=abc", SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, sign(raw).replace("sha256=", "sha1="), SECRET)).toBe(false);
    expect(verifyMetaSignature(raw, null, SECRET)).toBe(false);
  });

  it("refuses everything when no secret is set", () => {
    expect(verifyMetaSignature(raw, sign(raw, ""), undefined)).toBe(false);
    expect(verifyMetaSignature(raw, sign(raw, ""), "")).toBe(false);
  });
});

describe("parseWebhook", () => {
  const from = "2348031234567";

  it("reads a tapped template button", () => {
    const events = parseWebhook(
      body({
        messages: [
          {
            id: "wamid.1",
            from,
            type: "button",
            context: { id: "wamid.sent" },
            button: { payload: "652f1a2b3c4d5e6f70819230:CONFIRM", text: "Confirm" },
          },
        ],
      }),
      PHONE_ID,
    );
    expect(events).toEqual([
      { kind: "reply", id: "wamid.1", from, payload: "652f1a2b3c4d5e6f70819230:CONFIRM", label: "Confirm", contextId: "wamid.sent" },
    ]);
  });

  it("reads a picked list row", () => {
    const [event] = parseWebhook(
      body({
        messages: [
          {
            id: "wamid.2",
            from,
            type: "interactive",
            interactive: { type: "list_reply", list_reply: { id: "652f1a2b3c4d5e6f70819230:DECLINE:other", title: "Other reason" } },
          },
        ],
      }),
      PHONE_ID,
    );
    expect(event).toMatchObject({ kind: "reply", payload: "652f1a2b3c4d5e6f70819230:DECLINE:other", label: "Other reason", contextId: null });
  });

  it("reads text, and marks other message types", () => {
    const events = parseWebhook(
      body({
        messages: [
          { id: "wamid.3", from, type: "text", text: { body: "STOP" } },
          { id: "wamid.4", from, type: "image", image: { id: "media" } },
        ],
      }),
      PHONE_ID,
    );
    expect(events).toEqual([
      { kind: "text", id: "wamid.3", from, text: "STOP" },
      { kind: "other", id: "wamid.4", from },
    ]);
  });

  it("reads delivery news, with the error code of a failed send", () => {
    const events = parseWebhook(
      body({
        statuses: [
          { id: "wamid.out1", status: "read", recipient_id: from },
          { id: "wamid.out2", status: "failed", errors: [{ code: 131026, title: "Message undeliverable" }] },
        ],
      }),
      PHONE_ID,
    );
    expect(events).toEqual([
      { kind: "status", messageId: "wamid.out1", status: "read", error: null },
      { kind: "status", messageId: "wamid.out2", status: "failed", error: "131026 Message undeliverable" },
    ]);
  });

  it("only takes events for our own number", () => {
    const message = { id: "wamid.5", from, type: "text", text: { body: "hi" } };
    expect(parseWebhook(body({ messages: [message] }, "someone-else"), PHONE_ID)).toEqual([]);
    expect(parseWebhook(body({ messages: [message] }), undefined)).toEqual([]);
  });

  it("skips anything not shaped as Meta documents it", () => {
    expect(parseWebhook(null, PHONE_ID)).toEqual([]);
    expect(parseWebhook({ object: "page", entry: [] }, PHONE_ID)).toEqual([]);
    expect(parseWebhook({ object: "whatsapp_business_account", entry: "nope" }, PHONE_ID)).toEqual([]);
    const events = parseWebhook(
      body({
        messages: [
          { from, type: "text", text: { body: "no id" } },
          { id: "wamid.6", type: "text", text: { body: "no sender" } },
          { id: 42, from, type: "text" },
          "not an object",
        ],
      }),
      PHONE_ID,
    );
    expect(events).toEqual([]);
  });

  it("keeps every event in a batch and bounds the length of each value", () => {
    // No event cap: Meta does not resend a call answered 200, so a dropped event is lost.
    const many = Array.from({ length: 80 }, (_, i) => ({ id: `wamid.${i}`, from, type: "text", text: { body: "x".repeat(2_000) } }));
    const events = parseWebhook(body({ messages: many }), PHONE_ID);
    expect(events).toHaveLength(80);
    expect(events[0]).toMatchObject({ kind: "text" });
    expect((events[0] as { text: string }).text).toHaveLength(500);
  });

  it("keeps only the digits of the sender's number", () => {
    const [event] = parseWebhook(body({ messages: [{ id: "wamid.7", from: "+234 803-123-4567", type: "text", text: { body: "hi" } }] }), PHONE_ID);
    expect(event).toMatchObject({ from: "2348031234567" });
  });
});

describe("readPayload", () => {
  const id = "652f1a2b3c4d5e6f70819230";

  it("reads an id and an action", () => {
    expect(readPayload(`${id}:CONFIRM`)).toEqual({ id, action: "CONFIRM", reason: null });
  });

  it("reads a decline reason", () => {
    expect(readPayload(`${id}:DECLINE:too_many_patients`)).toEqual({ id, action: "DECLINE", reason: "too_many_patients" });
  });

  it("refuses anything else", () => {
    for (const payload of [
      null,
      "",
      "CANCEL:652f1a2b3c4d5e6f70819220",
      `${id}:confirm`,
      `${id.toUpperCase()}:CONFIRM`,
      `${id}:CONFIRM:Other`,
      `${id}:CONFIRM:../../etc`,
      `${id}:CONFIRM\n`,
      `${id}:${"A".repeat(21)}`,
      `{"$ne":null}:CONFIRM`,
    ]) {
      expect(readPayload(payload)).toBeNull();
    }
  });
});
