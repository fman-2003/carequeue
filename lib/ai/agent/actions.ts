import "server-only";

import mongoose from "mongoose";
import Appointment from "@/lib/models/Appointment";
import DoctorRequest from "@/lib/models/DoctorRequest";
import InviteCode from "@/lib/models/InviteCode";
import Notification from "@/lib/models/Notification";
import User from "@/lib/models/User";
import type { IChatRef } from "@/lib/models/ChatSession";
import { DOCTOR_DECLINE_REASONS, type ActionKind, type DoctorDeclineReason } from "@/lib/constants";
import { canDoctorSeePatient } from "@/lib/auth/access";
import { shortName, startTime, ymdOf } from "./format";
import type { RefBook } from "./refs";
import type { AgentUser } from "./tool";

/**
 * A button under Tunji's reply. Everything in it comes from the database
 * now, never from the model's text: the model only chose which refs to
 * show. Tapping it sends `request`, which is one of the app's normal API
 * routes, so the route's own checks run again (role, owner, clinic, time).
 */
export type ChatAction = {
  ref: string;
  kind: ActionKind;
  /** The doctor (for a patient) or the patient (for a doctor), or the code's last letters. */
  name: string;
  date?: string; // YYYY-MM-DD
  time?: string; // "08:30"
  /** Decline only: the reason the patient will read. */
  note?: string;
  request: { method: "POST" | "PATCH" | "DELETE"; url: string; body?: Record<string, string> };
};

/** At most this many buttons under one reply. */
const MAX_ACTIONS = 5;

type Named = { _id: mongoose.Types.ObjectId; name: string };
type Build = (ref: IChatRef, user: AgentUser) => Promise<Omit<ChatAction, "ref" | "kind"> | null>;

const nameById = async (id: unknown) => (await User.findById(id).select("name").lean<Named>())?.name ?? null;

/** A slot: a patient books it for themselves, a doctor for the patient the slot was found for. */
const book: Build = async (slot, user) => {
  const patientId = user.role === "patient" ? user.userId : user.role === "doctor" ? slot.patientId && String(slot.patientId) : null;
  if (!patientId || !user.clinicId || !slot.doctorId || !slot.date || !slot.timeSlot) return null;
  if (user.role === "doctor" && String(slot.doctorId) !== user.userId) return null;
  const doctor = await User.findOne({ _id: slot.doctorId, role: "doctor", clinicId: user.clinicId }).select("name").lean<Named>();
  if (!doctor) return null;
  // A doctor's button names the patient only while the doctor may still see them (same clinic, still theirs).
  if (user.role === "doctor" && !(await canDoctorSeePatient(user.userId, user.clinicId, patientId))) return null;
  const name = user.role === "doctor" ? shortName(await nameById(patientId)) : doctor.name;
  if (!name) return null;
  return {
    name,
    date: slot.date,
    time: startTime(slot.timeSlot),
    request: {
      method: "POST",
      url: "/api/appointments",
      body: { patientId, doctorId: String(slot.doctorId), clinicId: user.clinicId, date: slot.date, timeSlot: slot.timeSlot },
    },
  };
};

type VisitRow = { _id: mongoose.Types.ObjectId; date: Date; timeSlot: string; doctorId: Named | null; patientId: Named | null };

const joinWaitlist: Build = async (ref, user) => {
  const visit = await Appointment.findOne({ _id: ref.id, patientId: user.userId, status: "confirmed", startsAt: { $gt: new Date() } })
    .select("date timeSlot doctorId")
    .populate("doctorId", "name")
    .lean<VisitRow>();
  if (!visit?.doctorId) return null;
  return {
    name: visit.doctorId.name,
    date: ymdOf(visit.date),
    time: startTime(visit.timeSlot),
    request: { method: "POST", url: "/api/waitlist", body: { appointmentId: String(visit._id) } },
  };
};

const confirmVisit: Build = async (ref, user) => {
  const visit = await Appointment.findOne({ _id: ref.id, doctorId: user.userId, clinicId: user.clinicId, status: "pending", startsAt: { $gt: new Date() } })
    .select("date timeSlot patientId")
    .populate("patientId", "name")
    .lean<VisitRow>();
  if (!visit?.patientId) return null;
  return {
    name: visit.patientId.name,
    date: ymdOf(visit.date),
    time: startTime(visit.timeSlot),
    request: { method: "PATCH", url: `/api/appointments/${visit._id}`, body: { status: "confirmed" } },
  };
};

/** Accept or decline goes through the request's notification, the same way as the Notifications page. */
const answerRequest: Build = async (ref, user) => {
  const request = await DoctorRequest.findOne({ _id: ref.id, doctorId: user.userId, status: "pending", expiresAt: { $gt: new Date() } })
    .select("patientId")
    .populate("patientId", "name")
    .lean<{ patientId: Named | null }>();
  const item = await Notification.findOne({ userId: user.userId, type: "doctor_request", "ref.id": ref.id, state: "open" }).select("_id").lean<{ _id: unknown }>();
  if (!request?.patientId || !item) return null;
  const decline = ref.action === "decline_request";
  const reason = ref.reason as DoctorDeclineReason | undefined;
  if (decline && !(reason && reason in DOCTOR_DECLINE_REASONS)) return null;
  const body: Record<string, string> = decline ? { action: "DECLINE", reason: reason! } : { action: "ACCEPT" };
  return {
    name: request.patientId.name,
    ...(decline && { note: DOCTOR_DECLINE_REASONS[reason!].short }),
    request: { method: "POST", url: `/api/notifications/${item._id}/respond`, body },
  };
};

const revokeInvite: Build = async (ref, user) => {
  const invite = await InviteCode.findOne({ _id: ref.id, clinicId: user.clinicId, usedBy: null, expiresAt: { $gt: new Date() } })
    .select("code expiresAt")
    .lean<{ code: string; expiresAt: Date }>();
  if (!invite) return null;
  return {
    name: `…${invite.code.slice(-4)}`,
    date: ymdOf(invite.expiresAt),
    request: { method: "DELETE", url: `/api/clinics/invite?code=${encodeURIComponent(invite.code)}` },
  };
};

/** Which role may get which button. A ref of another role's kind is dropped. */
const BUILDERS: Record<ActionKind, { role: AgentUser["role"][]; build: Build }> = {
  book: { role: ["patient", "doctor"], build: book },
  join_waitlist: { role: ["patient"], build: joinWaitlist },
  confirm_visit: { role: ["doctor"], build: confirmVisit },
  accept_request: { role: ["doctor"], build: answerRequest },
  decline_request: { role: ["doctor"], build: answerRequest },
  revoke_invite: { role: ["admin"], build: revokeInvite },
};

/**
 * Turns the markers the model wrote ([[S14]], [[X5]]) into buttons. Refs
 * the server never handed out to this chat, refs of the wrong kind, and
 * actions that no longer apply (the slot went, the visit was confirmed)
 * are dropped.
 */
export async function buildActions(ids: string[], refs: RefBook, user: AgentUser): Promise<ChatAction[]> {
  const actions: ChatAction[] = [];
  for (const id of ids) {
    if (actions.length >= MAX_ACTIONS) break;
    const ref = id.startsWith("S") ? refs.get(id, "slot") : refs.get(id, "action");
    const kind: ActionKind | undefined = ref?.kind === "slot" ? "book" : ref?.action;
    if (!ref || !kind || !BUILDERS[kind].role.includes(user.role)) continue;
    if (kind !== "book" && !mongoose.isObjectIdOrHexString(ref.id)) continue;
    const built = await BUILDERS[kind].build(ref, user);
    if (built) actions.push({ ref: ref.ref, kind, ...built });
  }
  return actions;
}
