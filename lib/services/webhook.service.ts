import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Notification from "@/lib/models/Notification";
import InboundMessage from "@/lib/models/InboundMessage";
import { sendList, sendText } from "@/lib/notifications/whatsapp";
import { readPayload, type InboundEvent, type MessageEvent } from "@/lib/notifications/whatsapp-webhook";
import { respondToNotification } from "@/lib/services/notification-actions";
import { firstName, recordWhatsAppStatus } from "@/lib/services/notification.service";
import { phoneVariants } from "@/lib/utils/phone";
import { AppError } from "@/lib/security/errors";
import { DECLINE_REASON_KEYS, DOCTOR_DECLINE_REASONS } from "@/lib/constants";

/**
 * What happens when someone writes to the CareQueue WhatsApp number:
 *   - a tapped button or list row answers its notification, through the
 *     same path the app uses (notification-actions.ts), and the result is
 *     sent back as a reply;
 *   - STOP and START turn WhatsApp messages off and on;
 *   - anything else gets a short help reply with the app link;
 *   - delivery news ("delivered", "read", "failed") updates the item.
 * People are found by phone number, the only link WhatsApp gives us.
 */

type Sender = { _id: unknown; name: string };
type Reply = Extract<MessageEvent, { kind: "reply" }>;

const STOP = new Set(["STOP", "UNSUBSCRIBE"]);
const START = new Set(["START", "SUBSCRIBE"]);
const appLink = () => `${process.env.NEXT_PUBLIC_APP_URL ?? ""}/dashboard/notifications`;

/** Runs each event from one webhook call. One failure does not stop the rest. */
export async function handleWhatsAppEvents(events: InboundEvent[]) {
  for (const event of events) {
    try {
      if (event.kind === "status") await recordWhatsAppStatus(event.messageId, event.status, event.error);
      else await handleMessage(event);
    } catch (err) {
      console.error(`[whatsapp] ${event.kind} event failed`, err);
    }
  }
}

/** True the first time a message id is seen. Meta can deliver the same message more than once. */
async function firstTime(messageId: string) {
  try {
    await InboundMessage.create({ _id: messageId });
    return true;
  } catch (err) {
    if ((err as { code?: number }).code === 11000) return false;
    throw err;
  }
}

async function handleMessage(event: MessageEvent) {
  await connectDB();
  if (!(await firstTime(event.id))) return;

  const to = event.from;
  const numbers = phoneVariants(`+${event.from}`);
  if (event.kind === "reply") return handleReply(event, numbers);

  const user = await User.findOne({ phone: { $in: numbers } }).select("name").lean<Sender>();
  if (!user) {
    await sendText(to, "We could not find a CareQueue account with this number. Please check the phone number in your profile in the app.");
    return;
  }

  if (event.kind === "text") {
    const word = event.text.toUpperCase().replace(/[^A-Z]/g, "");
    // Every account on this number, so STOP really stops all messages to it.
    if (STOP.has(word)) {
      await User.updateMany({ phone: { $in: numbers } }, { $set: { whatsappOptOut: true } });
      await sendText(to, "Done. You will not get CareQueue messages on WhatsApp any more. Your notifications are still in the app. Send START to turn them back on.");
      return;
    }
    if (START.has(word)) {
      await User.updateMany({ phone: { $in: numbers } }, { $set: { whatsappOptOut: false } });
      await sendText(to, "Done. CareQueue messages on WhatsApp are back on. Send STOP to turn them off.");
      return;
    }
    await sendText(
      to,
      `Hello ${firstName(user.name)}, to answer a message, tap its buttons. You can also see all your notifications in the app: ${appLink()}\n\nSend STOP to turn off WhatsApp messages.`,
    );
    return;
  }

  // Pictures, voice notes, and taps WhatsApp Web could not pass on.
  await sendText(
    to,
    `Sorry, we can only read text and button taps here. If you tapped a button on WhatsApp Web, please tap it on your phone, or answer in the app: ${appLink()}`,
  );
}

/**
 * Finds the item a tap answers, and its owner. The owner must have this
 * phone number, so nobody can answer someone else's item by sending its id.
 */
async function findTarget(event: Reply, numbers: string[]) {
  const fromPayload = readPayload(event.payload);
  const item = fromPayload
    ? await Notification.findById(fromPayload.id).select("userId type state actions").lean()
    : // Not a payload we made: find the item by the message being answered,
      // and the action by the button's label.
      event.contextId
      ? await Notification.findOne({ "whatsapp.messageId": event.contextId }).select("userId type state actions").lean()
      : null;
  if (!item) return null;

  const action = fromPayload?.action ?? item.actions.find((a) => a.label.toLowerCase() === event.label?.toLowerCase())?.id;
  if (!action) return null;

  const owner = await User.findOne({ _id: item.userId, phone: { $in: numbers } }).select("name").lean<Sender>();
  if (!owner) return null;
  return { item, owner, action, reason: fromPayload?.reason ?? null };
}

async function handleReply(event: Reply, numbers: string[]) {
  const to = event.from;
  const target = await findTarget(event, numbers);
  if (!target) {
    await sendText(to, `This button no longer works. Please use the app: ${appLink()}`);
    return;
  }
  const { item, owner, action, reason } = target;
  const itemId = String(item._id);

  // Declining a patient needs a reason. Ask with a list; picking a row
  // comes back here with the reason in its id.
  if (item.type === "doctor_request" && action === "DECLINE" && !reason && item.state === "open") {
    await sendList(to, {
      body: "Why are you declining? The patient will see the reason you pick.",
      button: "Pick a reason",
      rows: DECLINE_REASON_KEYS.map((key) => ({
        id: `${itemId}:DECLINE:${key}`,
        title: DOCTOR_DECLINE_REASONS[key].short,
        description: DOCTOR_DECLINE_REASONS[key].text,
      })),
    });
    return;
  }

  try {
    const { message } = await respondToNotification(String(owner._id), itemId, action, { via: "whatsapp", reason });
    await sendText(to, message);
  } catch (err) {
    if (!(err instanceof AppError)) console.error("[whatsapp] answer failed", err);
    await sendText(to, err instanceof AppError ? err.message : "Sorry, something went wrong. Please try again in the app.");
  }
}
