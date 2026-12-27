import mongoose from "mongoose";
import AgentAuditLog from "@/lib/models/AgentAuditLog";
import ChatSession from "@/lib/models/ChatSession";
import User from "@/lib/models/User";
import { NOTIFY_FIELDS, notifyUser } from "@/lib/services/notification.service";
import { formatMoment } from "@/lib/utils/time";
import type { Language } from "@/lib/constants";
import type { AgentUser } from "./tool";

/**
 * Emergencies are found by fixed word rules, before the model runs, so a
 * model mistake or a prompt trick can never hide one. Patients only:
 * doctors talk about symptoms as part of their work.
 *
 * Text is compared without case and without Yoruba tone marks and
 * under-dots, so "àyà mi ń dùn" and "aya mi n dun" both match.
 * The Yoruba rules need a check by a native speaker.
 */
const EN = [
  /\bchest (pain|pains|hurts?|tight(ness)?)\b/,
  /\b(pain|tightness) in (my|the|his|her) chest\b/,
  /\b(can ?not|can't|cant|unable to|struggling to|hard to|trouble|difficulty) breath(e|ing)\b/,
  /\bnot breathing\b/,
  /\bshort(ness)? of breath\b/,
  /\bchoking\b/,
  /\b(heavy|severe|serious|a lot of|lots of) bleeding\b/,
  /\bbleeding (a lot|heavily|badly|non ?stop)\b/,
  /\b(won't|wont|will not|can't|cant) stop bleeding\b/,
  /\bbleeding (won't|wont|will not|doesn't|does not|has not|hasn't) stop(ped)?\b/,
  /\b(unconscious|passed out|fainted|fainting|collapsed|unresponsive)\b/,
  /\b(seizure|seizures|convulsion|convulsions|convulsing)\b/,
  /\b(stroke|heart attack)\b/,
  /\b(overdose|overdosed|poisoned|swallowed poison)\b/,
  /\b(suicide|suicidal|kill myself|end my life|want to die|wanna die|hurt myself|harm myself|self[- ]?harm)\b/,
];

const YO = [
  /\baya (mi )?n dun\b/, // my chest hurts
  /\birora aya\b/, // chest pain
  /\b(mi o|ko) le mi\b/, // I / he cannot breathe
  /\beje (n jade|pupo|ko duro)\b/, // blood coming out, a lot of blood, bleeding will not stop
  /\bdaku\b/, // fainted
  /\bgiri\b/, // convulsion
  /\bmo fe ku\b/, // I want to die
  /\bpa ara mi\b/, // kill myself
  /\bpajawiri\b/, // emergency
];

const normalize = (text: string) =>
  text
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’`]/g, "'")
    .replace(/\s+/g, " ");

/** The language of the rule that matched, or null when the text looks safe. */
export function findEmergency(text: string): Language | null {
  const plain = normalize(text);
  if (EN.some((rule) => rule.test(plain))) return "en";
  if (YO.some((rule) => rule.test(plain))) return "yo";
  return null;
}

type Clinic = { name: string; phone?: string | null } | null;

/** The fixed reply shown before the model's. */
export function emergencyText(language: Language, clinic: Clinic, doctorsTold: boolean) {
  const yo = language === "yo";
  const lines = [
    yo
      ? "Tí èyí bá jẹ́ pàjáwìrì, ẹ lọ sí ẹ̀ka pàjáwìrì ilé ìwòsàn tó sún mọ́ yín jù lọ báyìí, tàbí ẹ pe 112."
      : "If this is an emergency, go to the nearest hospital emergency unit now, or call 112.",
    clinic?.phone ? (yo ? `Ilé ìwòsàn yín: ${clinic.name}, ${clinic.phone}.` : `Your clinic: ${clinic.name}, ${clinic.phone}.`) : null,
    doctorsTold ? (yo ? "A ti sọ fún dókítà yín." : "I have let your doctor know.") : null,
  ];
  return `${lines.filter(Boolean).join(" ")}\n\n`;
}

/** One alert per patient per this many minutes, so repeated messages do not flood the doctors. */
const ALERT_EVERY_MINUTES = 30;
const MAX_DOCTORS = 20;

/**
 * Tells the patient's doctor (or every doctor at the clinic when the
 * patient has none) that Tunji flagged a message. The alert names the
 * patient and the time, never the message. Returns true if doctors were
 * told now or in the last 30 minutes.
 */
export async function alertDoctors(user: AgentUser, sessionId: mongoose.Types.ObjectId): Promise<boolean> {
  if (user.role !== "patient" || !user.clinicId) return false;
  type Doctor = { _id: mongoose.Types.ObjectId; phone?: string; whatsappOptOut?: boolean };
  const find = (filter: Record<string, unknown>) =>
    User.find({ role: "doctor", clinicId: user.clinicId, ...filter }).select(NOTIFY_FIELDS).limit(MAX_DOCTORS).lean<Doctor[]>();
  // Their own doctor; if they have none, or that doctor left the clinic, every doctor there.
  const preferred = user.preferredDoctorId ? await find({ _id: user.preferredDoctorId }) : [];
  const doctors = preferred.length ? preferred : await find({});
  if (!doctors.length) return false;

  // Claims the alert in one atomic step: two messages at once send it once.
  const now = new Date();
  const claimed = await ChatSession.updateOne(
    { _id: sessionId, $or: [{ alertedAt: null }, { alertedAt: { $lt: new Date(now.getTime() - ALERT_EVERY_MINUTES * 60_000) } }] },
    { $set: { alertedAt: now } },
  );
  if (claimed.modifiedCount === 0) return true; // already told a short while ago

  const values = { patient: user.name, time: formatMoment(now) };
  await Promise.allSettled([
    ...doctors.map((doctor) => notifyUser(doctor, "patient_urgent", values)),
    AgentAuditLog.create({ userId: user.userId, role: user.role, clinicId: user.clinicId, tool: "emergency_alert", input: "", outcome: "ok" }),
  ]);
  return true;
}
