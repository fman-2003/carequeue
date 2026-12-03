import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Waitlist from "@/lib/models/Waitlist";
import Appointment from "@/lib/models/Appointment";
import { sendWhatsAppMessage } from "@/lib/notifications/whatsapp";
import { notificationTemplates } from "@/lib/notifications/templates";
import { formatDay } from "@/lib/utils/time";
import { respondToWaitlist } from "@/lib/services/waitlist.service";
import { changeAppointmentStatus } from "@/lib/services/appointment.service";
import { isPatientAtClinic } from "@/lib/auth/access";
import { ACTIVE_STATUSES } from "@/lib/constants";

/**
 * Replies and buttons from WhatsApp. People are matched by phone number,
 * the only link WhatsApp gives us. Every status change goes through
 * changeAppointmentStatus, the same function the dashboard uses, so the
 * rules and the follow-up messages are identical.
 */

type WhatsAppUser = { _id: unknown; name: string; phone: string; role: string; clinicId?: unknown };

const reply = (to: string, message: string) => sendWhatsAppMessage({ to, message });

/** Runs an action and turns a refusal into a friendly WhatsApp reply. */
async function attempt(user: WhatsAppUser, action: () => Promise<unknown>) {
  try {
    await action();
  } catch (err) {
    await reply(user.phone, `Sorry ${user.name}, ${(err as Error).message}`);
  }
}

async function findUser(phone: string) {
  await connectDB();
  // Twilio may send +234..., 234... or 0... for the same number.
  const variants = [phone, phone.replace("+", ""), phone.replace("+234", "0")];
  return User.findOne({ phone: { $in: variants } }).select("name phone role clinicId").lean<WhatsAppUser>();
}

const notLinked = (phone: string) =>
  reply(phone, "We couldn't find an account linked to this number. Please contact your clinic directly.");

/** Typed replies: ACCEPT, DECLINE, CONFIRM, CANCEL. */
export async function handleIncomingWhatsApp({ phone, command }: { phone: string; command: string }) {
  const user = await findUser(phone);
  if (!user) return notLinked(phone);

  switch (command) {
    case "ACCEPT":
    case "DECLINE": {
      // The most recent open offer for this patient.
      const entry = await Waitlist.findOne({ patientId: user._id, status: "notified" }).sort({ notifiedAt: -1 }).lean();
      if (!entry) {
        return reply(user.phone, `Hi ${user.name}, we don't have an active slot offer for you right now.`);
      }
      return attempt(user, () => respondToWaitlist(String(entry._id), String(user._id), command));
    }

    case "CONFIRM": {
      const next = await Appointment.findOne({ patientId: user._id, status: "pending", startsAt: { $gte: new Date() } })
        .sort({ startsAt: 1 })
        .select("_id")
        .lean();
      if (!next) {
        return reply(user.phone, `Hi ${user.name}, we couldn't find a pending appointment to confirm.`);
      }
      return attempt(user, () => changeAppointmentStatus(String(next._id), "confirmed", "system"));
    }

    case "CANCEL": {
      const next = await Appointment.findOne({
        patientId: user._id,
        status: { $in: ACTIVE_STATUSES },
        startsAt: { $gte: new Date() },
      })
        .sort({ startsAt: 1 })
        .select("_id")
        .lean();
      if (!next) {
        return reply(user.phone, `Hi ${user.name}, we couldn't find an upcoming appointment to cancel.`);
      }
      return attempt(user, () => changeAppointmentStatus(String(next._id), "cancelled", "patient"));
    }

    default: {
      const menu = notificationTemplates.unknownCommand(user.name);
      return sendWhatsAppMessage({ to: user.phone, message: menu.message, buttons: menu.buttons });
    }
  }
}

/** Button presses. Payload format: "ACTION:id". */
export async function handleButtonPayload({ phone, payload }: { phone: string; payload: string }) {
  const colon = payload.indexOf(":");
  if (colon === -1) {
    console.error("Invalid button payload format");
    return;
  }
  const action = payload.slice(0, colon).toUpperCase();
  const id = payload.slice(colon + 1);
  if (!/^[0-9a-fA-F]{24}$/.test(id)) return;

  const user = await findUser(phone);
  if (!user) return notLinked(phone);

  switch (action) {
    case "CANCEL":
      return patientCancel(user, id);
    case "DOCCONFIRM":
      return doctorAction(user, id, "confirmed");
    case "DOCCANCEL":
      return doctorAction(user, id, "cancelled");
    case "ACCEPT":
      return attempt(user, () => respondToWaitlist(id, String(user._id), "ACCEPT"));
    case "DECLINE":
      return attempt(user, async () => {
        await respondToWaitlist(id, String(user._id), "DECLINE");
        await reply(user.phone, `Understood ${user.name}. We'll notify you if another slot opens up. 👍`);
      });
    default:
      console.error("Unknown button action:", action);
  }
}

async function patientCancel(user: WhatsAppUser, appointmentId: string) {
  // Matched on patientId: a button can only cancel the sender's own booking.
  const mine = await Appointment.exists({ _id: appointmentId, patientId: user._id });
  if (!mine) {
    return reply(user.phone, `Hi ${user.name}, we couldn't find that appointment.`);
  }
  return attempt(user, () => changeAppointmentStatus(appointmentId, "cancelled", "patient"));
}

async function doctorAction(user: WhatsAppUser, appointmentId: string, next: "confirmed" | "cancelled") {
  const appointment = await Appointment.findOne({ _id: appointmentId, doctorId: user._id, clinicId: user.clinicId })
    .populate("patientId", "name")
    .lean<{ _id: unknown; patientId: { _id: unknown; name: string } | null; date: Date; timeSlot: string }>();

  if (user.role !== "doctor" || !appointment) {
    return reply(user.phone, `Hi Dr. ${user.name}, we couldn't find that appointment.`);
  }
  if (!(await isPatientAtClinic(appointment.patientId?._id, String(user.clinicId)))) {
    return reply(user.phone, `Hi Dr. ${user.name}, this patient has moved to another clinic.`);
  }

  await attempt(user, async () => {
    await changeAppointmentStatus(appointmentId, next, "doctor");
    const who = appointment.patientId?.name ?? "the patient";
    await reply(
      user.phone,
      `${next === "confirmed" ? "✅ Confirmed" : "Cancelled"}: ${who}, ${formatDay(appointment.date)} at ${appointment.timeSlot}.`,
    );
  });
}
