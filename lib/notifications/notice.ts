/**
 * How a dialog says who will hear about a change. It never names a channel
 * (WhatsApp, email, the app): how people are told is decided in
 * notification.service.ts, so channels can change without editing dialogs.
 */
export type Audience = "patient" | "doctor";

const WHO: Record<Audience, string> = {
  patient: "The patient",
  doctor: "Your doctor",
};

/** "The patient will be notified." */
export const notifyLine = (who: Audience) => `${WHO[who]} will be notified.`;

/** The other side of a visit, seen from the person changing it. */
export const otherParty = (role: string): Audience => (role === "patient" ? "doctor" : "patient");
