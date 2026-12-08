/**
 * Plain constants shared by models, validation and UI. No mongoose import
 * here, so client components can use this file without pulling the
 * database driver into the browser bundle.
 */

export const ROLES = ["admin", "doctor", "patient"] as const;
export type UserRole = (typeof ROLES)[number];

/** English or Yoruba, for the AI assistant and notifications. */
export const LANGUAGES = ["en", "yo"] as const;
export type Language = (typeof LANGUAGES)[number];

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

/** Upload size limits, checked by the server (lib/security/fileValidation.ts) and shown in the forms. */
export const AVATAR_MAX_BYTES = 5 * 1024 * 1024;
export const DOCUMENT_MAX_BYTES = 15 * 1024 * 1024;
