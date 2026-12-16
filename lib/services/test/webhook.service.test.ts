import { beforeEach, describe, expect, it, vi } from "vitest";

/*
 * What the WhatsApp number does with each kind of event, with the
 * database and the Meta sender replaced by mocks.
 */

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  user: { findOne: vi.fn(), updateMany: vi.fn() },
  notification: { findById: vi.fn(), findOne: vi.fn() },
  inbound: { create: vi.fn() },
  sendText: vi.fn(),
  sendList: vi.fn(),
  respondToNotification: vi.fn(),
  recordWhatsAppStatus: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));
vi.mock("@/lib/models/Notification", () => ({ default: mocks.notification }));
vi.mock("@/lib/models/InboundMessage", () => ({ default: mocks.inbound }));
vi.mock("@/lib/notifications/whatsapp", () => ({ sendText: mocks.sendText, sendList: mocks.sendList }));
vi.mock("@/lib/services/notification-actions", () => ({ respondToNotification: mocks.respondToNotification }));
vi.mock("@/lib/services/notification.service", () => ({
  firstName: (name?: string) => name?.split(" ")[0] ?? "there",
  recordWhatsAppStatus: mocks.recordWhatsAppStatus,
}));

import { AppError } from "@/lib/security/errors";
import { DECLINE_REASON_KEYS } from "@/lib/constants";
import type { InboundEvent } from "@/lib/notifications/whatsapp-webhook";
import { handleWhatsAppEvents } from "../webhook.service";

// Model.findX(...).select(...).lean()
const found = (value: unknown) => ({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(value) }) });

const FROM = "2348031234567";
const ITEM_ID = "652f1a2b3c4d5e6f70819230";
const ada = { _id: "652f1a2b3c4d5e6f70819200", name: "Ada Obi" };
const visitRequest = {
  _id: ITEM_ID,
  userId: ada._id,
  type: "appointment_request",
  state: "open",
  actions: [
    { id: "CONFIRM", label: "Confirm" },
    { id: "CANCEL", label: "Cancel visit" },
  ],
};

const text = (body: string, id = "wamid.text1"): InboundEvent => ({ kind: "text", id, from: FROM, text: body });
const tap = (payload: string | null, extra: Partial<Extract<InboundEvent, { kind: "reply" }>> = {}): InboundEvent => ({
  kind: "reply",
  id: "wamid.tap1",
  from: FROM,
  payload,
  label: null,
  contextId: null,
  ...extra,
});
const lastReply = () => String(mocks.sendText.mock.calls.at(-1)?.[1] ?? "");

describe("WhatsApp webhook service", () => {
  beforeEach(() => {
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.inbound.create.mockResolvedValue({});
    mocks.sendText.mockResolvedValue({ messageId: "wamid.out" });
    mocks.sendList.mockResolvedValue({ messageId: "wamid.out" });
    mocks.user.updateMany.mockResolvedValue({});
  });

  it("acts on a message once, even when Meta delivers it twice", async () => {
    mocks.inbound.create.mockRejectedValue(Object.assign(new Error("duplicate key"), { code: 11000 }));
    await handleWhatsAppEvents([text("hello")]);
    expect(mocks.user.findOne).not.toHaveBeenCalled();
    expect(mocks.sendText).not.toHaveBeenCalled();
  });

  it("tells an unknown number that no account was found", async () => {
    mocks.user.findOne.mockReturnValue(found(null));
    await handleWhatsAppEvents([text("hello")]);
    expect(mocks.sendText).toHaveBeenCalledWith(FROM, expect.stringContaining("could not find a CareQueue account"));
  });

  it("looks the sender up by every saved form of their number", async () => {
    mocks.user.findOne.mockReturnValue(found(ada));
    await handleWhatsAppEvents([text("hello")]);
    expect(mocks.user.findOne).toHaveBeenCalledWith({ phone: { $in: ["+2348031234567", "08031234567", "2348031234567"] } });
  });

  it("turns WhatsApp off for every account on the number when they send STOP", async () => {
    mocks.user.findOne.mockReturnValue(found(ada));
    await handleWhatsAppEvents([text(" stop! ")]);
    expect(mocks.user.updateMany).toHaveBeenCalledWith(
      { phone: { $in: expect.arrayContaining(["+2348031234567"]) } },
      { $set: { whatsappOptOut: true } },
    );
    expect(lastReply()).toContain("START");
  });

  it("turns WhatsApp back on with START", async () => {
    mocks.user.findOne.mockReturnValue(found(ada));
    await handleWhatsAppEvents([text("START")]);
    expect(mocks.user.updateMany).toHaveBeenCalledWith(expect.anything(), { $set: { whatsappOptOut: false } });
  });

  it("answers other text with a short help message", async () => {
    mocks.user.findOne.mockReturnValue(found(ada));
    await handleWhatsAppEvents([text("When is my visit?")]);
    expect(lastReply()).toMatch(/^Hello Ada, to answer a message, tap its buttons/);
    expect(mocks.respondToNotification).not.toHaveBeenCalled();
  });

  it("answers a tapped button through the same path as the app", async () => {
    mocks.notification.findById.mockReturnValue(found(visitRequest));
    mocks.user.findOne.mockReturnValue(found(ada));
    mocks.respondToNotification.mockResolvedValue({ message: "Visit confirmed." });

    await handleWhatsAppEvents([tap(`${ITEM_ID}:CONFIRM`)]);

    expect(mocks.respondToNotification).toHaveBeenCalledWith(ada._id, ITEM_ID, "CONFIRM", { via: "whatsapp", reason: null });
    expect(lastReply()).toBe("Visit confirmed.");
  });

  it("checks that the item's owner has the sender's number", async () => {
    mocks.notification.findById.mockReturnValue(found(visitRequest));
    mocks.user.findOne.mockReturnValue(found(null));

    await handleWhatsAppEvents([tap(`${ITEM_ID}:CONFIRM`)]);

    expect(mocks.user.findOne).toHaveBeenCalledWith({ _id: ada._id, phone: { $in: expect.arrayContaining(["+2348031234567"]) } });
    expect(mocks.respondToNotification).not.toHaveBeenCalled();
    expect(lastReply()).toContain("no longer works");
  });

  it("finds the item from the message answered when the payload is not ours", async () => {
    mocks.notification.findOne.mockReturnValue(found(visitRequest));
    mocks.user.findOne.mockReturnValue(found(ada));
    mocks.respondToNotification.mockResolvedValue({ message: "Visit cancelled." });

    await handleWhatsAppEvents([tap(null, { label: "Cancel visit", contextId: "wamid.sent1" })]);

    expect(mocks.notification.findOne).toHaveBeenCalledWith({ "whatsapp.messageId": "wamid.sent1" });
    expect(mocks.respondToNotification).toHaveBeenCalledWith(ada._id, ITEM_ID, "CANCEL", expect.objectContaining({ via: "whatsapp" }));
  });

  it("says an old button no longer works, without touching any record", async () => {
    // A Twilio-era payload: "CANCEL:<appointment id>".
    await handleWhatsAppEvents([tap("CANCEL:652f1a2b3c4d5e6f70819220")]);
    expect(mocks.notification.findById).not.toHaveBeenCalled();
    expect(mocks.respondToNotification).not.toHaveBeenCalled();
    expect(lastReply()).toContain("no longer works");
  });

  it("asks a doctor for a reason before declining a patient", async () => {
    mocks.notification.findById.mockReturnValue(
      found({ ...visitRequest, type: "doctor_request", actions: [{ id: "ACCEPT", label: "Accept" }, { id: "DECLINE", label: "Decline" }] }),
    );
    mocks.user.findOne.mockReturnValue(found(ada));

    await handleWhatsAppEvents([tap(`${ITEM_ID}:DECLINE`)]);

    expect(mocks.respondToNotification).not.toHaveBeenCalled();
    const [to, list] = mocks.sendList.mock.calls[0];
    expect(to).toBe(FROM);
    expect(list.rows.map((row: { id: string }) => row.id)).toEqual(DECLINE_REASON_KEYS.map((key) => `${ITEM_ID}:DECLINE:${key}`));
    // WhatsApp list limits: 10 rows, 24-character titles, 72-character descriptions.
    expect(list.rows.length).toBeLessThanOrEqual(10);
    for (const row of list.rows) {
      expect(row.title.length).toBeLessThanOrEqual(24);
      expect(row.description.length).toBeLessThanOrEqual(72);
    }
  });

  it("declines with the reason from the picked row", async () => {
    mocks.notification.findById.mockReturnValue(found({ ...visitRequest, type: "doctor_request" }));
    mocks.user.findOne.mockReturnValue(found(ada));
    mocks.respondToNotification.mockResolvedValue({ message: "Declined." });

    await handleWhatsAppEvents([tap(`${ITEM_ID}:DECLINE:too_many_patients`)]);

    expect(mocks.sendList).not.toHaveBeenCalled();
    expect(mocks.respondToNotification).toHaveBeenCalledWith(ada._id, ITEM_ID, "DECLINE", { via: "whatsapp", reason: "too_many_patients" });
  });

  it("sends back the reason when the answer is refused", async () => {
    mocks.notification.findById.mockReturnValue(found(visitRequest));
    mocks.user.findOne.mockReturnValue(found(ada));
    mocks.respondToNotification.mockRejectedValue(new AppError("Already handled. Confirmed in the app.", 409));

    await handleWhatsAppEvents([tap(`${ITEM_ID}:CONFIRM`)]);

    expect(lastReply()).toBe("Already handled. Confirmed in the app.");
  });

  it("hides unexpected errors behind a general reply", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.notification.findById.mockReturnValue(found(visitRequest));
    mocks.user.findOne.mockReturnValue(found(ada));
    mocks.respondToNotification.mockRejectedValue(new Error("connection reset"));

    await handleWhatsAppEvents([tap(`${ITEM_ID}:CONFIRM`)]);

    expect(lastReply()).not.toContain("connection reset");
    expect(lastReply()).toContain("something went wrong");
  });

  it("records delivery news, and one failed event does not stop the rest", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.recordWhatsAppStatus.mockRejectedValueOnce(new Error("db down")).mockResolvedValue(undefined);

    await handleWhatsAppEvents([
      { kind: "status", messageId: "wamid.a", status: "delivered", error: null },
      { kind: "status", messageId: "wamid.b", status: "failed", error: "131026 Message undeliverable" },
    ]);

    expect(mocks.recordWhatsAppStatus).toHaveBeenCalledTimes(2);
    expect(mocks.recordWhatsAppStatus).toHaveBeenLastCalledWith("wamid.b", "failed", "131026 Message undeliverable");
  });
});
