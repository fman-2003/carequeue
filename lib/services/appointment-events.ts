import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import ChatSession from "@/lib/models/ChatSession";
import { notificationTemplates as t } from "@/lib/notifications/templates";
import { notify } from "@/lib/notifications/notify";
import { formatDay, lagosToday } from "@/lib/utils/time";
import { removeFromWaitlist, triggerWaitlist } from "@/lib/services/waitlist.service";
import type { AppointmentStatus } from "@/lib/constants";

/**
 * What happens after an appointment is booked or changes status:
 * WhatsApp messages, waitlist clean-up and offering a freed slot.
 * One place, used by the dashboard, the WhatsApp buttons, the AI chat
 * and clinic transfers. Runs in the background (see runInBackground).
 */

export type AppointmentLike = {
  _id: unknown;
  patientId: unknown;
  doctorId: unknown;
  clinicId: unknown;
  date: Date;
  timeSlot: string;
  startsAt: Date;
  status: AppointmentStatus;
};

async function loadParties(appt: AppointmentLike) {
  await connectDB();
  const [patient, doctor, clinic] = await Promise.all([
    User.findById(appt.patientId).select("name phone").lean<{ name: string; phone?: string }>(),
    User.findById(appt.doctorId).select("name phone").lean<{ name: string; phone?: string }>(),
    Clinic.findById(appt.clinicId).select("name").lean<{ name: string }>(),
  ]);
  return {
    patient,
    doctor,
    clinicName: clinic?.name ?? "your clinic",
    day: formatDay(appt.date),
    id: String(appt._id),
  };
}

export async function afterBooking(appt: AppointmentLike, highRisk: boolean) {
  const { patient, doctor, clinicName, day, id } = await loadParties(appt);
  const patientName = patient?.name ?? "there";
  const jobs: Promise<unknown>[] = [];

  if (appt.status === "confirmed") {
    // Booked by the doctor: the patient just gets the confirmation.
    jobs.push(notify(patient, t.appointmentConfirmedByDoctor(patientName, day, appt.timeSlot, clinicName, id)));
  } else {
    // Booked by the patient: the doctor is asked to confirm.
    jobs.push(notify(patient, t.appointmentBookedForPatient(patientName, day, appt.timeSlot, clinicName, id)));
    jobs.push(notify(doctor, t.appointmentBookedForDoctor(doctor?.name ?? "", day, appt.timeSlot, clinicName, id)));
  }

  // The cut-off for "high risk" was chosen during training and stored
  // with the model; there is no hardcoded number here.
  if (highRisk) {
    jobs.push(notify(patient, t.highRiskReminder(patientName, day, appt.timeSlot, clinicName, id)));
  }

  // The patient's chat must not offer the slot they just took.
  jobs.push(ChatSession.updateOne({ userId: String(appt.patientId), day: lagosToday() }, { $set: { slotSnapshot: null } }));

  await Promise.allSettled(jobs);
}

export async function afterStatusChange(appt: AppointmentLike, previous: AppointmentStatus) {
  const { patient, doctor, clinicName, day, id } = await loadParties(appt);
  const patientName = patient?.name ?? "there";
  const jobs: Promise<unknown>[] = [];

  switch (appt.status) {
    case "confirmed":
      jobs.push(notify(patient, t.appointmentConfirmedByDoctor(patientName, day, appt.timeSlot, clinicName, id)));
      break;
    case "completed":
      jobs.push(notify(patient, t.appointmentCompletedForPatient(patientName, day, appt.timeSlot, clinicName)));
      break;
    case "no-show":
      jobs.push(notify(patient, t.appointmentNoShowForPatient(patientName, day, appt.timeSlot, clinicName)));
      break;
    case "cancelled":
      jobs.push(notify(patient, t.appointmentCancelledForPatient(patientName, day, appt.timeSlot, clinicName)));
      jobs.push(notify(doctor, t.appointmentCancelledForDoctor(doctor?.name ?? "", day, appt.timeSlot, clinicName)));
      break;
  }

  // A closed appointment no longer needs an earlier slot.
  if (appt.status !== "pending" && appt.status !== "confirmed") {
    jobs.push(removeFromWaitlist(appt._id));
  }

  // A cancelled future slot is offered to the next patient waiting for
  // this doctor. Both pending and confirmed bookings held the slot.
  const heldSlot = previous === "pending" || previous === "confirmed";
  if (appt.status === "cancelled" && heldSlot && appt.startsAt.getTime() > Date.now()) {
    jobs.push(triggerWaitlist(String(appt.clinicId), String(appt.doctorId), appt.date, appt.timeSlot));
  }

  const results = await Promise.allSettled(jobs);
  for (const r of results) {
    if (r.status === "rejected") console.error("[appointment-events]", r.reason);
  }
}
