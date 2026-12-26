import { z } from "zod";
import { getMedicalProfile, getVisitRecords } from "@/lib/services/ehr.service";
import { ageOf, listOf, nameOf, note, shortDay, ymdOf } from "../format";

/**
 * Health records as short text, shared by the patient and doctor tools.
 * Always read live from the database, never from the chat.
 *
 * Left out on purpose: the emergency contact, insurance details and the
 * exact date of birth (age is enough). The doctor's working notes
 * (`clinicalNotes`) are only included for doctors: patients do not see
 * them in the app either.
 */
export const RECORD_PARTS = ["profile", "visits", "medicines"] as const;
export const recordPart = z.enum(RECORD_PARTS).describe("profile: blood group, allergies and conditions. visits: recent visit records. medicines: current medicines.");
export type RecordPart = (typeof RECORD_PARTS)[number];

const MAX_VISITS = 5;

type Profile = {
  bloodGroup?: string;
  genotype?: string;
  dateOfBirth?: Date;
  gender?: string;
  height?: number;
  weight?: number;
  allergies?: string[];
  chronicConditions?: string[];
  pastSurgeries?: string[];
  familyHistory?: string[];
  currentMedications?: { name: string; dosage: string; frequency: string }[];
};

type Visit = {
  createdAt: Date;
  doctorId?: { name?: string } | null;
  clinicId?: { name?: string } | null;
  vitals?: Record<string, string | number | undefined>;
  chiefComplaint?: string;
  diagnosis?: string;
  clinicalNotes?: string;
  treatmentPlan?: string;
  prescriptions?: { medication: string; dosage: string; frequency: string; duration: string; instructions?: string }[];
  labTestsOrdered?: string[];
  followUpDate?: Date;
  referral?: string;
};

export async function readRecord(patientId: string, part: RecordPart, { withNotes }: { withNotes: boolean }): Promise<string> {
  if (part === "visits") {
    const visits = ((await getVisitRecords(patientId, { withNotes })) as unknown as Visit[]).slice(0, MAX_VISITS);
    if (!visits.length) return "VISITS: none on record.";
    return ["VISITS (newest first, at most 5)", ...visits.map((v) => visitText(v, withNotes))].join("\n");
  }

  const profile = (await getMedicalProfile(patientId)) as Profile | null;
  if (part === "medicines") {
    const medicines = profile?.currentMedications ?? [];
    if (!medicines.length) return "CURRENT MEDICINES: none on record.";
    return ["CURRENT MEDICINES", ...medicines.map((m) => `- ${nameOf(m.name)}: ${nameOf(m.dosage, "?")}, ${nameOf(m.frequency, "?")}`)].join("\n");
  }

  if (!profile) return "PROFILE: the patient has not filled in a health profile yet.";
  const age = ageOf(profile.dateOfBirth);
  return [
    "PROFILE",
    `Age: ${age ?? "not given"}. Gender: ${profile.gender ?? "not given"}.`,
    `Blood group: ${profile.bloodGroup ?? "not given"}. Genotype: ${profile.genotype ?? "not given"}.`,
    `Height: ${profile.height ? `${profile.height} cm` : "not given"}. Weight: ${profile.weight ? `${profile.weight} kg` : "not given"}.`,
    `Allergies: ${listOf(profile.allergies)}.`,
    `Long-term conditions: ${listOf(profile.chronicConditions)}.`,
    `Past surgeries: ${listOf(profile.pastSurgeries)}.`,
    `Family history: ${listOf(profile.familyHistory)}.`,
  ].join("\n");
}

function visitText(v: Visit, withNotes: boolean) {
  const vitals = Object.entries(v.vitals ?? {})
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .map(([key, value]) => `${key} ${value}`)
    .join(", ");
  const prescriptions = (v.prescriptions ?? []).map(
    (p) => `${nameOf(p.medication)} ${nameOf(p.dosage, "")} ${nameOf(p.frequency, "")} for ${nameOf(p.duration, "?")}`.replace(/\s+/g, " "),
  );
  return [
    `- ${shortDay(ymdOf(v.createdAt))}, ${nameOf(v.doctorId?.name, "a doctor")} at ${nameOf(v.clinicId?.name, "a clinic")}`,
    `  Complaint: ${note(v.chiefComplaint, 200)}. Diagnosis: ${note(v.diagnosis, 200)}.`,
    `  Vitals: ${vitals || "none"}.`,
    `  Treatment plan: ${note(v.treatmentPlan, 300)}.`,
    `  Prescriptions: ${listOf(prescriptions)}.`,
    `  Lab tests: ${listOf(v.labTestsOrdered)}. Follow-up: ${v.followUpDate ? shortDay(ymdOf(v.followUpDate)) : "none"}. Referral: ${note(v.referral, 120)}.`,
    ...(withNotes ? [`  Doctor's notes: ${note(v.clinicalNotes, 500)}.`] : []),
  ].join("\n");
}
