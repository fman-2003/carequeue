/** GET /api/users/preferred-doctor: the patient's doctor and any request. */
export type DoctorStatus = {
  clinicName: string | null;
  doctor: { _id: string; name: string; email: string | null; phone: string | null; hours: string | null } | null;
  pending: { _id: string; doctorName: string; createdAt: string; expiresAt: string } | null;
  /** The latest answer that was not a yes, from the last 14 days. */
  lastAnswer: { status: "declined" | "expired"; doctorName: string; reason: string | null; at: string } | null;
};

export const DOCTOR_STATUS_URL = "/api/users/preferred-doctor";

/** A doctor in a picker, with their days and hours as text ("Mon, Wed · 09:00 to 12:00"). */
export type DoctorOption = { _id: string; name: string; hours: string | null };
