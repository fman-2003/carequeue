import { beforeAll, describe, expect, it, vi } from "vitest";
import Appointment from "@/lib/models/Appointment";
import Notification, { type INotification } from "@/lib/models/Notification";
import Waitlist from "@/lib/models/Waitlist";
import { changeAppointmentStatus, createAppointment } from "@/lib/services/appointment.service";
import { respondToNotification } from "@/lib/services/notification-actions";
import { OFFER_MINUTES, getWaitlist, joinWaitlist, respondToWaitlist } from "@/lib/services/waitlist.service";
import { itemFor, seedTwoClinics, statusOf, workingDay } from "./fixtures";

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

beforeAll(async () => {
  world = await seedTwoClinics();
});

async function confirmedBooking(patient: World["patients"][number], date: string, timeSlot: string) {
  const { appointment: appt } = await createAppointment(
    { patientId: patient.userId, clinicId: world.clinicA.id, doctorId: world.doctorA2.userId, date, timeSlot },
    patient,
  );
  await changeAppointmentStatus(String(appt._id), "confirmed", "doctor");
  return String(appt._id);
}

describe("waitlist", () => {
  it("offers a freed earlier slot to the waiting patient, who can take it", async () => {
    const [early, waiting] = world.patients;
    const laterId = await confirmedBooking(waiting, workingDay(6), "11:00 - 11:30");
    const earlyId = await confirmedBooking(early, workingDay(2), "09:00 - 09:30");

    const entry = await joinWaitlist(laterId, waiting.userId);
    expect(await statusOf(joinWaitlist(laterId, waiting.userId))).toBe(409);

    const [mine] = await getWaitlist(waiting);
    expect(mine).toMatchObject({ place: 1 });

    // Cancelling the early booking offers its slot (in the background).
    await changeAppointmentStatus(earlyId, "cancelled", "patient");
    await vi.waitFor(
      async () => {
        const offered = await Waitlist.findById(entry._id).lean<{ status: string }>();
        expect(offered!.status).toBe("notified");
      },
      { timeout: 15_000, interval: 250 },
    );

    // The offer is in Notifications too, with its own timer.
    const offer = await itemFor(waiting.userId, "waitlist_offer", entry._id);
    expect(offer).toMatchObject({ kind: "action", state: "open" });
    expect(offer.expiresAt!.getTime() - Date.now()).toBeGreaterThan((OFFER_MINUTES - 5) * 60_000);

    await respondToWaitlist(String(entry._id), waiting.userId, "ACCEPT");

    // Accepted from the waitlist page: the offer's buttons close everywhere.
    const closed = await Notification.findById(offer._id).lean<INotification>();
    expect(closed).toMatchObject({ state: "closed", outcome: { action: "ACCEPT" } });
    expect(await statusOf(respondToNotification(waiting.userId, String(offer._id), "DECLINE", { via: "whatsapp" }))).toBe(409);

    const moved = await Appointment.findOne({ patientId: waiting.userId, status: "confirmed" }).lean<{ timeSlot: string }>();
    expect(moved!.timeSlot).toBe("09:00 - 09:30");
    expect((await Appointment.findById(laterId).lean<{ status: string }>())!.status).toBe("cancelled");
    expect((await Waitlist.findById(entry._id).lean<{ status: string }>())!.status).toBe("accepted");
  });

  it("refuses a late answer to an offer, and moves the slot on", async () => {
    const [, , early, waiting] = world.patients;
    const laterId = await confirmedBooking(waiting, workingDay(9), "11:00 - 11:30");
    const earlyId = await confirmedBooking(early, workingDay(4), "10:00 - 10:30");
    const entry = await joinWaitlist(laterId, waiting.userId);

    await changeAppointmentStatus(earlyId, "cancelled", "patient");
    const offer = await itemFor(waiting.userId, "waitlist_offer", entry._id);

    // The 45 minutes pass with no answer.
    const past = new Date(Date.now() - 1000);
    await Waitlist.updateOne({ _id: entry._id }, { $set: { expiresAt: past } });
    await Notification.updateOne({ _id: offer._id }, { $set: { expiresAt: past } });

    const late = respondToNotification(waiting.userId, String(offer._id), "ACCEPT", { via: "whatsapp" });
    await expect(late).rejects.toMatchObject({ status: 410, message: expect.stringMatching(/^This offer ended at/) });
    expect((await Notification.findById(offer._id).lean<INotification>())!.outcome!.action).toBe("EXPIRE");
    // The offer is handed on at once, not at the next sweep.
    await vi.waitFor(
      async () => expect((await Waitlist.findById(entry._id).lean<{ status: string }>())!.status).toBe("expired"),
      { timeout: 15_000, interval: 250 },
    );
    expect((await Appointment.findById(laterId).lean<{ status: string }>())!.status).toBe("confirmed");
  });

  it("only accepts confirmed, upcoming bookings of the caller", async () => {
    const [p1, , p3] = world.patients;
    const p3Booking = await confirmedBooking(p3, workingDay(7), "14:00 - 14:30");
    expect(await statusOf(joinWaitlist(p3Booking, p1.userId))).toBe(404);
  });
});
