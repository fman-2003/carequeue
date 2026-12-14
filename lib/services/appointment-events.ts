import { connectDB, type Id } from "@/lib/db";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import ChatSession from "@/lib/models/ChatSession";
import { NOTIFY_FIELDS, firstName, notifyUser, type Contact } from "@/lib/services/notification.service";
import { formatDay, lagosToday } from "@/lib/utils/time";
import { removeFromWaitlist, triggerWaitlist } from "@/lib/services/waitlist.service";
import type { AppointmentStatus } from "@/lib/constants";

/**
 * What happens after an appointment is booked or changes status:
 * notifications (app and WhatsApp), waitlist clean-up and offering a
 * freed slot. One place, used by the dashboard, the WhatsApp buttons, the
 * AI chat and clinic transfers. Runs in the background (see runInBackground).
 */

export type AppointmentLike = {
  _id: Id;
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
    User.findById(appt.patientId).select(NOTIFY_FIELDS).lean<Contact>(),
    User.findById(appt.doctorId).select(NOTIFY_FIELDS).lean<Contact>(),
    Clinic.findById(appt.clinicId).select("name").lean<{ name: string }>(),
  ]);
  const values = {
    name: firstName(patient?.name),
    patient: patient?.name ?? "a patient",
    doctor: doctor?.name ?? "your doctor",
    clinic: clinic?.name ?? "your clinic",
    day: formatDay(appt.date),
    time: appt.timeSlot.slice(0, 5),
  };
  // Buttons about this visit work until it starts.
  const untilStart = { ref: { model: "Appointment" as const, id: appt._id }, expiresAt: appt.startsAt };
  return { patient, doctor, values, untilStart };
}

export async function afterBooking(appt: AppointmentLike, highRisk: boolean) {
  const { patient, doctor, values, untilStart } = await loadParties(appt);
  const jobs: Promise<unknown>[] = [];

  if (appt.status === "confirmed") {
    // Booked by the doctor: the patient just gets the confirmation.
    jobs.push(notifyUser(patient, "appointment_confirmed", values, untilStart));
  } else {
    // Booked by the patient: the doctor is asked to confirm.
    jobs.push(notifyUser(patient, "appointment_booked", values, untilStart));
    jobs.push(notifyUser(doctor, "appointment_request", values, untilStart));
  }

  // The cut-off for "high risk" was chosen during training and stored
  // with the model; there is no hardcoded number here.
  if (highRisk) jobs.push(notifyUser(patient, "high_risk_check_in", values, untilStart));

  // The patient's chat must not offer the slot they just took.
  jobs.push(ChatSession.updateOne({ userId: String(appt.patientId), day: lagosToday() }, { $set: { slotSnapshot: null } }));

  await Promise.allSettled(jobs);
}

/**
 * Items about the old status were already closed by changeAppointmentStatus.
 * This sends the new ones and moves the waitlist on.
 */
export async function afterStatusChange(appt: AppointmentLike, previous: AppointmentStatus) {
  const { patient, doctor, values, untilStart } = await loadParties(appt);
  const jobs: Promise<unknown>[] = [];

  switch (appt.status) {
    case "confirmed":
      jobs.push(notifyUser(patient, "appointment_confirmed", values, untilStart));
      break;
    case "completed":
      jobs.push(notifyUser(patient, "visit_completed", values));
      break;
    case "no-show":
      jobs.push(notifyUser(patient, "visit_missed", values));
      break;
    case "cancelled":
      jobs.push(notifyUser(patient, "appointment_cancelled_patient", values));
      jobs.push(notifyUser(doctor, "appointment_cancelled_doctor", values));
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
