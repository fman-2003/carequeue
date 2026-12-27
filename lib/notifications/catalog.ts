import { oneLine } from "@/lib/utils/text";

/**
 * Every notification CareQueue sends, in one place. The same title and
 * text fill the item on the Notifications page and the WhatsApp message,
 * so both channels always say the same thing.
 *
 * Text rules, so Meta approves the WhatsApp templates (the template
 * script checks them):
 *   - blanks are {lower_case_names};
 *   - a text cannot start or end with a blank, and blanks need words between them;
 *   - no * or _ formatting: the app shows plain text.
 * After changing any text here, run `npm run whatsapp:templates` and wait
 * for approval. Until then WhatsApp refuses that type and only the app item is made.
 *
 * No database imports here: the browser uses this file too.
 */

/** Language of the WhatsApp templates made from this catalog. */
export const TEMPLATE_LANGUAGE = "en";

export type NotificationKind = "action" | "info";
/** Where an answer came from. "system" is the app itself (expiry, clean-up). */
export type Channel = "app" | "whatsapp" | "system";
export type NotificationAction = { id: string; label: string };

type Entry = {
  /** "action" items go to the Needs action tab, "info" items to Updates. */
  kind: NotificationKind;
  title: string;
  body: string;
  actions?: readonly NotificationAction[];
  /** Page the item opens. */
  link: string;
  /** false: app only, no WhatsApp message. */
  whatsapp: boolean;
};

const CANCEL_VISIT = { id: "CANCEL", label: "Cancel visit" } as const;

export const CATALOG = {
  appointment_request: {
    kind: "action",
    title: "New visit request",
    body: "Hello Dr. {doctor}, a visit with you was booked by {patient} at {clinic} on {day} at {time}. Please confirm or cancel the visit.",
    actions: [{ id: "CONFIRM", label: "Confirm" }, CANCEL_VISIT],
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  appointment_booked: {
    kind: "info",
    title: "Visit booked",
    body: "Hello {name}, your visit at {clinic} on {day} at {time} is booked. Your doctor will confirm it soon.",
    actions: [CANCEL_VISIT],
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  appointment_confirmed: {
    kind: "info",
    title: "Visit confirmed",
    body: "Hello {name}, your visit at {clinic} on {day} at {time} is confirmed. If your plans change, please cancel the visit.",
    actions: [CANCEL_VISIT],
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  /** Sent the evening before each confirmed visit (the visit-reminders cron job). */
  visit_reminder: {
    kind: "info",
    title: "Visit tomorrow",
    body: "Hello {name}, this is a reminder of your visit with Dr. {doctor} at {clinic} on {day} at {time}. If you cannot come, please cancel so another patient can have the time.",
    actions: [CANCEL_VISIT],
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  high_risk_check_in: {
    kind: "info",
    title: "Checking in",
    body: "Hello {name}, your visit at {clinic} on {day} at {time} is coming up. If you can no longer come, please cancel so another patient can have the time.",
    actions: [CANCEL_VISIT],
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  appointment_cancelled_patient: {
    kind: "info",
    title: "Visit cancelled",
    body: "Hello {name}, your visit at {clinic} on {day} at {time} was cancelled. You can book a new time in the app.",
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  appointment_cancelled_doctor: {
    kind: "info",
    title: "Visit cancelled",
    body: "Hello Dr. {doctor}, the visit with {patient} at {clinic} on {day} at {time} was cancelled. The time is free again.",
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  visit_completed: {
    kind: "info",
    title: "Thank you for visiting",
    body: "Hello {name}, thank you for your visit to {clinic} on {day}. We hope you got the care you needed.",
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  visit_missed: {
    kind: "info",
    title: "Missed visit",
    body: "Hello {name}, we missed you at {clinic} on {day} at {time}. You can book a new time in the app.",
    link: "/dashboard/appointments",
    whatsapp: true,
  },
  waitlist_joined: {
    kind: "info",
    title: "You joined the waitlist",
    body: "Hello {name}, you are number {place} on the waitlist for Dr. {doctor}. We will tell you when an earlier time opens.",
    link: "/dashboard/waitlist",
    whatsapp: true,
  },
  waitlist_offer: {
    kind: "action",
    title: "Earlier time available",
    body: "Hello {name}, an earlier time with Dr. {doctor} at {clinic} is free on {day} at {time}. You have {minutes} minutes to accept it. If you decline, you keep your current visit and leave the waitlist.",
    actions: [
      { id: "ACCEPT", label: "Accept" },
      { id: "DECLINE", label: "Decline" },
    ],
    link: "/dashboard/notifications",
    whatsapp: true,
  },
  doctor_request: {
    kind: "action",
    title: "New patient request",
    body: "Hello Dr. {doctor}, the patient {patient} would like you as their doctor at {clinic}. Please accept or decline within {days} days.",
    actions: [
      { id: "ACCEPT", label: "Accept" },
      { id: "DECLINE", label: "Decline" },
    ],
    link: "/dashboard/notifications",
    whatsapp: true,
  },
  doctor_request_accepted: {
    kind: "info",
    title: "Doctor request accepted",
    body: "Hello {name}, Dr. {doctor} accepted you as a patient at {clinic}. You can now book visits with your doctor.",
    link: "/dashboard/settings",
    whatsapp: true,
  },
  doctor_request_declined: {
    kind: "info",
    title: "Doctor request declined",
    body: "Hello {name}, Dr. {doctor} could not accept you as a patient. Reason: {reason} You can choose another doctor in the app.",
    link: "/dashboard/settings",
    whatsapp: true,
  },
  doctor_request_expired: {
    kind: "info",
    title: "Doctor request expired",
    body: "Hello {name}, Dr. {doctor} did not answer your request in time. You can send it again or choose another doctor in the app.",
    link: "/dashboard/settings",
    whatsapp: true,
  },
  patient_left: {
    kind: "info",
    title: "Patient left your list",
    body: "Your patient {patient} changed their doctor choice. You can still open the notes of visits you ran.",
    link: "/dashboard/my-patients",
    whatsapp: false,
  },
  /** Tunji's fixed emergency rules matched a patient's message. The message itself is never included. */
  patient_urgent: {
    kind: "info",
    title: "Urgent: check on a patient",
    body: "Tunji flagged a message from your patient {patient} as a possible emergency at {time}. Please contact them now.",
    link: "/dashboard/my-patients",
    whatsapp: false,
  },
} as const satisfies Record<string, Entry>;

export type NotificationType = keyof typeof CATALOG;

/** The types that have buttons. Each one needs a handler (lib/services/notification-actions.ts); the compiler checks it. */
export type AnswerableType = {
  [K in NotificationType]: (typeof CATALOG)[K] extends { actions: readonly unknown[] } ? K : never;
}[NotificationType];
export type CatalogEntry = Entry;

/** One entry, with its optional fields typed. */
export const entryOf = (type: NotificationType): Entry => CATALOG[type];

/** Name of the WhatsApp template for a type. */
export const templateName = (type: NotificationType) => `cq_${type}`;

/** The blank names in a text, in order: "Hi {name}, {day}" -> ["name", "day"]. */
export function blanks(text: string): string[] {
  return [...new Set([...text.matchAll(/\{([a-z_]+)\}/g)].map((m) => m[1]))];
}

/** Fills the blanks. A missing value becomes "-", so no blank is ever left empty. */
/** Longest value put into a blank. A text has at most a few blanks, so it stays well under 1024. */
const VALUE_MAX = 120;

export function fill(text: string, values: Record<string, string>): string {
  return text.replace(
    /\{([a-z_]+)\}/g,
    // Each value is one line and capped, so a long name can never push the
    // body past the 1024-character limit (app item and WhatsApp alike).
    (_, key: string) => oneLine(values[key] ?? "", VALUE_MAX) || "-",
  );
}

// ─── outcome of a closed item ───────────────────────────────────────

export type Outcome = {
  action: string;
  actorId?: string | null;
  actorRole?: string | null;
  via: Channel;
  at: string | Date;
  reason?: string | null;
};

const VERBS: Record<string, string> = {
  CONFIRM: "confirmed",
  CANCEL: "cancelled",
  ACCEPT: "accepted",
  DECLINE: "declined",
  WITHDRAW: "withdrawn",
  COMPLETE: "visit completed",
  NO_SHOW: "marked as missed",
  EXPIRE: "ended",
  UNAVAILABLE: "no longer available",
};
/** Outcomes that happen to the item, with no person behind them. */
const NO_ACTOR = new Set(["COMPLETE", "NO_SHOW", "EXPIRE", "UNAVAILABLE"]);

const capital = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/**
 * "You accepted on WhatsApp", "Cancelled by the patient in the app",
 * "Ended". `viewerId` is who reads it, so their own answers read "You ...".
 */
export function describeOutcome(outcome: Outcome, viewerId?: string): string {
  const verb = VERBS[outcome.action] ?? "closed";
  if (NO_ACTOR.has(outcome.action)) return capital(verb);

  let text: string;
  if (outcome.actorId && outcome.actorId === viewerId) text = `You ${verb}`;
  else if (outcome.actorRole && outcome.actorRole !== "system")
    text = `${capital(verb)} by the ${outcome.actorRole}`;
  else text = capital(verb);

  if (outcome.via === "app") text += " in the app";
  if (outcome.via === "whatsapp") text += " on WhatsApp";
  if (outcome.reason) text += `: ${outcome.reason}`;
  return text;
}
