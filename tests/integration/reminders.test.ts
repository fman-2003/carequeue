import { beforeAll, describe, expect, it } from "vitest";
import Appointment from "@/lib/models/Appointment";
import Notification from "@/lib/models/Notification";
import { sendVisitReminders } from "@/lib/services/reminder.service";
import { respondToNotification } from "@/lib/services/notification-actions";
import { addDays, lagosToday } from "@/lib/utils/time";
import { itemFor, seedTwoClinics } from "./fixtures";

/*
 * The evening-before reminder: who gets one, that nobody gets two (Vercel
 * may run a cron job twice), and that its Cancel button works.
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

const tomorrow = addDays(lagosToday(), 1);

/** A visit at Clinic A with Doctor A1. */
function visit(patientIndex: number, day: string, timeSlot: string, status: string) {
  return Appointment.create({
    patientId: world.patients[patientIndex].userId,
    doctorId: world.doctorA1.userId,
    clinicId: world.clinicA.id,
    date: new Date(`${day}T00:00:00Z`),
    timeSlot,
    status,
  });
}

const reminders = () => Notification.find({ type: "visit_reminder" }).lean();

beforeAll(async () => {
  world = await seedTwoClinics();
});

describe("visit reminders", () => {
  it("reminds confirmed visits tomorrow, once, even when two runs overlap", async () => {
    const due = await visit(0, tomorrow, "09:00 - 09:30", "confirmed");
    await visit(1, tomorrow, "10:00 - 10:30", "pending"); // not confirmed yet
    await visit(2, tomorrow, "11:00 - 11:30", "cancelled");
    await visit(3, addDays(tomorrow, 1), "09:00 - 09:30", "confirmed"); // the day after

    const [first, second] = await Promise.all([sendVisitReminders(), sendVisitReminders()]);
    expect(first.sent + second.sent).toBe(1);
    expect(first.left + second.left).toBe(0);
    expect(await sendVisitReminders()).toMatchObject({ day: tomorrow, sent: 0, left: 0 });

    const sent = await reminders();
    expect(sent).toHaveLength(1);
    expect(sent[0]).toMatchObject({
      userId: due.patientId,
      title: "Visit tomorrow",
      ref: { model: "Appointment", id: due._id },
      actions: [expect.objectContaining({ id: "CANCEL" })],
    });
    expect(sent[0].body).toContain("Dr. Doctor A1");
    expect(sent[0].body).toContain("09:00");
    expect(sent[0].expiresAt).toEqual(due.startsAt); // the button stops when the visit starts
    expect((await Appointment.findById(due._id).lean())?.reminderSent).toBe(true);
  });

  it("lets the patient cancel from the reminder", async () => {
    const [item] = await reminders();
    const patient = world.patients[0];
    await respondToNotification(patient.userId, String(item._id), "CANCEL", { via: "whatsapp" });
    const cancelled = await Appointment.findById(item.ref!.id).lean();
    expect(cancelled?.status).toBe("cancelled");
    expect(await itemFor(patient.userId, "visit_reminder", String(item.ref!.id))).toMatchObject({ state: "closed" });
  });
});
