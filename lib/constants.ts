/**
 * Plain constants shared by models, validation and UI. No mongoose import
 * here, so client components can use this file without pulling the
 * database driver into the browser bundle.
 */

export const ROLES = ["admin", "doctor", "patient"] as const;
export type UserRole = (typeof ROLES)[number];

/** Roles that must sign in with a second step (an authenticator app code) and get shorter sessions. */
export const STAFF_ROLES: readonly UserRole[] = ["doctor", "admin"];
export const isStaff = (role: string) => (STAFF_ROLES as readonly string[]).includes(role);

/** English or Yoruba, for Tunji (the AI assistant) only. Notifications and the rest of the app are in English. */
export const LANGUAGES = ["en", "yo"] as const;
export type Language = (typeof LANGUAGES)[number];

/** The sex field of the health profile. */
export const SEXES = ["male", "female"] as const;
export type Sex = (typeof SEXES)[number];

/**
 * What a Tunji button can do. Tunji only offers; the user taps the button,
 * and the normal API route for that action runs with all its checks.
 */
export const ACTION_KINDS = ["book", "join_waitlist", "confirm_visit", "accept_request", "decline_request", "revoke_invite"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

/** How long a password reset link works. */
export const RESET_LINK_MINUTES = 30;

/** A Nigerian mobile number: +234 or 0, then 70x/80x/81x/90x/91x and 8 digits. */
export const NG_PHONE = /^(\+234|0)[789][01]\d{8}$/;

export const APPOINTMENT_STATUSES = [
  "pending",
  "confirmed",
  "cancelled",
  "completed",
  "no-show",
] as const;
export type AppointmentStatus = (typeof APPOINTMENT_STATUSES)[number];

/** Statuses that hold a slot. Everything else frees it. */
export const ACTIVE_STATUSES: AppointmentStatus[] = ["pending", "confirmed"];

/** Reasons a patient can pick when changing clinic (radio buttons). */
export const TRANSFER_REASONS = [
  "moved_area",
  "closer_to_home",
  "doctor_referral",
  "needs_specialist",
  "long_waits",
  "unhappy_with_care",
  "insurance_change",
  "other",
] as const;
export type TransferReason = (typeof TRANSFER_REASONS)[number];

export const TRANSFER_REASON_LABELS: Record<TransferReason, string> = {
  moved_area: "I moved to a new area",
  closer_to_home: "Closer to my home or work",
  doctor_referral: "My doctor referred me",
  needs_specialist: "I need a specialist this clinic does not have",
  long_waits: "Long waits or no free slots",
  unhappy_with_care: "I am not happy with the care",
  insurance_change: "My HMO or insurance changed",
  other: "Other",
};

/** Clinic-change limits for patients. */
export const TRANSFER_RULES = {
  maxPerYear: 2,
  cooldownDays: 30,
  /** No change while a visit is this close. */
  blockWithinHours: 24,
} as const;

/** A patient's request for a doctor expires if the doctor does not answer in this many days. */
export const DOCTOR_REQUEST_DAYS = 3;

/**
 * Reasons a doctor can pick when declining a patient. `short` fits a
 * WhatsApp list row (24 characters); `text` is what the patient reads.
 */
export const DOCTOR_DECLINE_REASONS = {
  too_many_patients: { short: "Too many patients", text: "I have too many patients right now." },
  unavailable: { short: "Not available now", text: "I am away or on leave for a while." },
  not_my_specialty: { short: "Outside my specialty", text: "Your needs are outside my area of practice." },
  hours_dont_fit: { short: "Hours may not suit you", text: "My clinic days and hours may not suit you." },
  conflict_of_interest: { short: "Conflict of interest", text: "I know you personally, so another doctor is better for you." },
  leaving_clinic: { short: "Leaving this clinic", text: "I am leaving this clinic soon." },
  other: { short: "Other reason", text: "Please ask the clinic for details." },
} as const;
export type DoctorDeclineReason = keyof typeof DOCTOR_DECLINE_REASONS;
export const DECLINE_REASON_KEYS = Object.keys(DOCTOR_DECLINE_REASONS) as DoctorDeclineReason[];

/** Upload size limits, checked by the server (lib/security/fileValidation.ts) and shown in the forms. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
