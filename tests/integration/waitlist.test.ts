import { beforeAll, describe, expect, it, vi } from "vitest";
import Appointment from "@/lib/models/Appointment";
import Waitlist from "@/lib/models/Waitlist";
import { changeAppointmentStatus, createAppointment } from "@/lib/services/appointment.service";
import { getWaitlist, joinWaitlist, respondToWaitlist } from "@/lib/services/waitlist.service";
import { seedTwoClinics, statusOf, workingDay } from "./fixtures";

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

beforeAll(async () => {
  world = await seedTwoClinics();
});

async function confirmedBooking(patient: World["patients"][number], date: string, timeSlot: string) {
  const appt = await createAppointment(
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

    await respondToWaitlist(String(entry._id), waiting.userId, "ACCEPT");

    const moved = await Appointment.findOne({ patientId: waiting.userId, status: "confirmed" }).lean<{ timeSlot: string }>();
    expect(moved!.timeSlot).toBe("09:00 - 09:30");
    expect((await Appointment.findById(laterId).lean<{ status: string }>())!.status).toBe("cancelled");
    expect((await Waitlist.findById(entry._id).lean<{ status: string }>())!.status).toBe("accepted");
  });

  it("only accepts confirmed, upcoming bookings of the caller", async () => {
    const [p1, , p3] = world.patients;
    const p3Booking = await confirmedBooking(p3, workingDay(7), "14:00 - 14:30");
    expect(await statusOf(joinWaitlist(p3Booking, p1.userId))).toBe(404);
  });
});
