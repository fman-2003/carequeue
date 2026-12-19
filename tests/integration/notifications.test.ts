import { beforeAll, describe, expect, it } from "vitest";
import Appointment from "@/lib/models/Appointment";
import Notification, { type INotification } from "@/lib/models/Notification";
import { cancelAsPatient, createAppointment } from "@/lib/services/appointment.service";
import { respondToNotification } from "@/lib/services/notification-actions";
import { listNotifications, markUpdatesRead, notificationCounts, recordWhatsAppStatus } from "@/lib/services/notification.service";
import { itemFor, seedTwoClinics, statusOf, workingDay } from "./fixtures";

/*
 * The Notifications page and WhatsApp answer through one path. Whichever
 * answers first wins; the other side then hears "Already handled".
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

beforeAll(async () => {
  world = await seedTwoClinics();
});

/** A patient books Doctor A1; returns the visit and the doctor's "New visit request" item. */
async function booking(patientIndex: number, day: number, timeSlot: string) {
  const patient = world.patients[patientIndex];
  const { appointment } = await createAppointment(
    { patientId: patient.userId, clinicId: world.clinicA.id, doctorId: world.doctorA1.userId, date: workingDay(day), timeSlot },
    patient,
  );
  const request = await itemFor(world.doctorA1.userId, "appointment_request", appointment._id);
  return { patient, appointmentId: String(appointment._id), request, requestId: String(request._id) };
}

const visitStatus = async (id: string) => (await Appointment.findById(id).lean<{ status: string }>())!.status;
const reload = async (id: unknown) => (await Notification.findById(id).lean<INotification>())!;
const doctor = () => world.doctorA1.userId;

describe("notifications", () => {
  it("puts a booking in both people's lists, in the right tabs", async () => {
    const { patient, appointmentId, request, requestId } = await booking(0, 2, "09:00 - 09:30");
    expect(request).toMatchObject({ kind: "action", state: "open", ref: { model: "Appointment" } });
    expect(request.actions.map((a) => a.id)).toEqual(["CONFIRM", "CANCEL"]);
    // The buttons stop at the visit's start.
    expect(request.expiresAt).toBeTruthy();

    const booked = await itemFor(patient.userId, "appointment_booked", appointmentId);
    expect(booked.kind).toBe("info");

    expect((await notificationCounts(doctor())).open).toBeGreaterThanOrEqual(1);
    const page = await listNotifications(doctor(), "action", 1);
    expect(page.items.find((item) => item._id === requestId)).toMatchObject({ open: true, outcome: null });
    expect(Date.parse(page.serverNow)).not.toBeNaN();
  });

  it("answered in the app, a WhatsApp tap then hears it was handled", async () => {
    const { appointmentId, requestId } = await booking(1, 3, "09:00 - 09:30");

    const done = await respondToNotification(doctor(), requestId, "CONFIRM", { via: "app" });
    expect(done.message).toMatch(/confirmed/i);
    expect(await visitStatus(appointmentId)).toBe("confirmed");

    const late = respondToNotification(doctor(), requestId, "CONFIRM", { via: "whatsapp" });
    await expect(late).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/^Already handled\. You confirmed in the app/) });

    // The page shows it closed, with the answer.
    const page = await listNotifications(doctor(), "action", 1);
    expect(page.items.find((item) => item._id === requestId)).toMatchObject({ open: false, outcome: expect.stringMatching(/^You confirmed in the app/) });
  });

  it("answered on WhatsApp, the app's buttons close too", async () => {
    const { appointmentId, requestId } = await booking(2, 4, "09:00 - 09:30");

    await respondToNotification(doctor(), requestId, "CANCEL", { via: "whatsapp" });
    expect(await visitStatus(appointmentId)).toBe("cancelled");
    expect(await reload(requestId)).toMatchObject({ state: "closed", outcome: { action: "CANCEL", via: "whatsapp" } });
    expect(await statusOf(respondToNotification(doctor(), requestId, "CONFIRM", { via: "app" }))).toBe(409);
  });

  it("lets one of two answers at the same moment win, and shows the winner's", async () => {
    const { appointmentId, requestId } = await booking(3, 5, "09:00 - 09:30");

    const results = await Promise.allSettled([
      respondToNotification(doctor(), requestId, "CONFIRM", { via: "app" }),
      respondToNotification(doctor(), requestId, "CANCEL", { via: "whatsapp" }),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const winner = results[0].status === "fulfilled" ? "CONFIRM" : "CANCEL";
    const loser = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(loser.reason.status).toBe(409);

    expect(await visitStatus(appointmentId)).toBe(winner === "CONFIRM" ? "confirmed" : "cancelled");
    // Never "no longer available": the winner's answer shows.
    expect((await reload(requestId)).outcome!.action).toBe(winner);
  });

  it("closes the doctor's buttons when the patient cancels first", async () => {
    const { patient, appointmentId, requestId } = await booking(0, 6, "10:00 - 10:30");

    await cancelAsPatient(appointmentId, patient.userId, "app");
    expect(await reload(requestId)).toMatchObject({ state: "closed", outcome: { action: "CANCEL", actorRole: "patient", via: "app" } });

    const late = respondToNotification(doctor(), requestId, "CONFIRM", { via: "whatsapp" });
    await expect(late).rejects.toMatchObject({ status: 409, message: expect.stringMatching(/Cancelled by the patient in the app/) });
  });

  it("lets a patient cancel from their own item, and nobody else", async () => {
    const { patient, appointmentId } = await booking(1, 7, "10:00 - 10:30");
    const booked = await itemFor(patient.userId, "appointment_booked", appointmentId);
    const id = String(booked._id);

    // Someone else's item reads as "not found", whatever it is.
    expect(await statusOf(respondToNotification(world.patients[2].userId, id, "CANCEL", { via: "app" }))).toBe(404);
    // An answer the item does not offer.
    expect(await statusOf(respondToNotification(patient.userId, id, "CONFIRM", { via: "app" }))).toBe(400);

    await respondToNotification(patient.userId, id, "CANCEL", { via: "whatsapp" });
    expect(await visitStatus(appointmentId)).toBe("cancelled");
  });

  it("refuses an answer after the item's time is up, and closes it", async () => {
    const { requestId } = await booking(2, 8, "10:00 - 10:30");
    await Notification.updateOne({ _id: requestId }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    const page = await listNotifications(doctor(), "action", 1);
    expect(page.items.find((item) => item._id === requestId)).toMatchObject({ open: false, outcome: expect.stringMatching(/^Ended/) });

    const late = respondToNotification(doctor(), requestId, "CONFIRM", { via: "app" });
    await expect(late).rejects.toMatchObject({ status: 410 });
    expect((await reload(requestId)).outcome!.action).toBe("EXPIRE");
  });

  it("moves a WhatsApp delivery status forward only, and ignores unknown ones", async () => {
    const { requestId } = await booking(3, 9, "11:00 - 11:30");
    // No status yet: the old `in` check let "constructor" be saved here.
    await Notification.updateOne({ _id: requestId }, { $set: { whatsapp: { messageId: "wamid.test", status: null, error: null } } });
    const status = async () => (await reload(requestId)).whatsapp?.status;

    // Names every object inherits must not count as statuses.
    await recordWhatsAppStatus("wamid.test", "constructor");
    await recordWhatsAppStatus("wamid.test", "toString");
    expect(await status()).toBeNull();

    await recordWhatsAppStatus("wamid.test", "read");
    expect(await status()).toBe("read");
    // A late "delivered" never moves it back.
    await recordWhatsAppStatus("wamid.test", "delivered");
    expect(await status()).toBe("read");
  });

  it("counts unread updates until the Updates tab is opened", async () => {
    const patient = world.patients[0].userId;
    expect((await notificationCounts(patient)).unread).toBeGreaterThan(0);

    expect(await markUpdatesRead(patient)).toBeGreaterThan(0);
    expect((await notificationCounts(patient)).unread).toBe(0);
    const page = await listNotifications(patient, "info", 1);
    expect(page.items.length).toBeGreaterThan(0);
    expect(page.items.every((item) => item.read)).toBe(true);
  });
});
