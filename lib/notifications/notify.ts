import { sendWhatsAppMessage } from "@/lib/notifications/whatsapp";

type Recipient = { phone?: string | null } | null | undefined;
type Template = { message: string; buttons?: { id: string; title: string }[] };

/** Sends one WhatsApp message if the person has a phone. Never throws. */
export async function notify(to: Recipient, template: Template) {
  if (!to?.phone) return;
  // Set NOTIFICATIONS_DISABLED=1 in development and tests, so seeded
  // phone numbers never receive real WhatsApp messages.
  if (process.env.NOTIFICATIONS_DISABLED === "1") return;
  try {
    await sendWhatsAppMessage({ to: to.phone, message: template.message, buttons: template.buttons });
  } catch (err) {
    console.error("[notify] WhatsApp send failed", err);
  }
}
