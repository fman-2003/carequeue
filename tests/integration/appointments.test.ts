import { beforeAll, describe, expect, it } from "vitest";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import {
  changeAppointmentStatus,
  createAppointment,
  listAppointments,
} from "@/lib/services/appointment.service";
import { addDays, lagosToday, weekday } from "@/lib/utils/time";
import { seedTwoClinics, statusOf, workingDay } from "./fixtures";

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
type Actor = World["patients"][number];

let world: World;

function book(patient: Actor, doctor: Actor, date: string, timeSlot: string, by: Actor = patient) {
  return createAppointment(
    { patientId: patient.userId, clinicId: by.clinicId, doctorId: doctor.userId, date, timeSlot },
    by,
  ).then((booked) => booked.appointment);
}

beforeAll(async () => {
  world = await seedTwoClinics();
});

describe("booking", () => {
  it("lets only one of two racing requests take a slot", async () => {
    const [p1, p2] = world.patients;
    const day = workingDay(2);
    const results = await Promise.allSettled([
      book(p1, world.doctorA1, day, "09:00 - 09:30"),
      book(p2, world.doctorA1, day, "09:00 - 09:30"),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const lost = results.find((r) => r.status === "rejected") as PromiseRejectedResult;
    expect(lost.reason.status).toBe(409);
    expect(lost.reason.message).toMatch(/just taken/);
  });

  it("refuses a second active booking for one patient on the same day", async () => {
    const p3 = world.patients[2];
    const day = workingDay(3);
    expect(await statusOf(book(p3, world.doctorA1, day, "10:00 - 10:30"))).toBe(200);
    expect(await statusOf(book(p3, world.doctorA2, day, "11:00 - 11:30"))).toBe(409);
  });

  it("refuses a slot outside opening hours or off the grid", async () => {
    const p4 = world.patients[3];
    expect(await statusOf(book(p4, world.doctorA1, workingDay(4), "03:00 - 03:30"))).toBe(422);
    expect(await statusOf(book(p4, world.doctorA1, workingDay(4), "09:10 - 09:40"))).toBe(422);
  });

  it("refuses a day the clinic is closed", async () => {
    let saturday = lagosToday();
    while (weekday(saturday) !== 6) saturday = addDays(saturday, 1);
    expect(await statusOf(book(world.patients[3], world.doctorA1, saturday, "09:00 - 09:30"))).toBe(422);
  });

  it("refuses a patient booking for someone else", async () => {
    const [p1, , , p4] = world.patients;
    expect(await statusOf(book(p4, world.doctorA1, workingDay(5), "09:00 - 09:30", p1))).toBe(403);
  });

  it("refuses a doctor booking a patient from another clinic", async () => {
    const result = createAppointment(
      { patientId: world.patients[3].userId, clinicId: world.clinicB.id, doctorId: world.doctorB1.userId, date: workingDay(5), timeSlot: "09:00 - 09:30" },
      world.doctorB1,
    );
    expect(await statusOf(result)).toBe(404);
  });

  it("confirms at once when the doctor books", async () => {
    const appt = await book(world.patients[3], world.doctorA2, workingDay(6), "13:00 - 13:30", world.doctorA2);
    expect(appt.status).toBe("confirmed");
  });

  it("refuses an admin booking", async () => {
    expect(await statusOf(book(world.patients[3], world.doctorA1, workingDay(7), "09:00 - 09:30", world.adminA))).toBe(403);
  });
});

describe("status changes", () => {
  it("follows the allowed steps only, and frees the slot when cancelled", async () => {
    const [p1, p2] = world.patients;
    const day = workingDay(8);
    const appt = await book(p1, world.doctorA1, day, "14:00 - 14:30");
    const id = String(appt._id);

    expect(await statusOf(changeAppointmentStatus(id, "completed", "doctor"))).toBe(409); // not its day yet
    expect(await statusOf(changeAppointmentStatus(id, "confirmed", "doctor"))).toBe(200);
    expect(await statusOf(changeAppointmentStatus(id, "pending", "doctor"))).toBe(409);
    expect(await statusOf(changeAppointmentStatus(id, "cancelled", "patient"))).toBe(200);
    expect(await statusOf(changeAppointmentStatus(id, "confirmed", "doctor"))).toBe(409); // final

    // The partial unique index ignores cancelled bookings.
    expect(await statusOf(book(p2, world.doctorA1, day, "14:00 - 14:30"))).toBe(200);
  });

  it("lets only one of two racing status changes win", async () => {
    const appt = await book(world.patients[0], world.doctorA2, workingDay(9), "09:00 - 09:30");
    const id = String(appt._id);
    const results = await Promise.all([
      statusOf(changeAppointmentStatus(id, "confirmed", "doctor")),
      statusOf(changeAppointmentStatus(id, "cancelled", "doctor")),
    ]);
    expect(results.sort()).toEqual([200, 409]);
  });
});

describe("listing", () => {
  beforeAll(async () => {
    // 24 finished visits over the past weeks: 3 patients x 8 days.
    const docs = [];
    for (let d = 1; d <= 8; d++) {
      for (const [i, patient] of world.patients.slice(0, 3).entries()) {
        docs.push({
          patientId: patient.userId,
          doctorId: i === 0 ? world.doctorA2.userId : world.doctorA1.userId,
          clinicId: world.clinicA.id,
          date: new Date(`${addDays(lagosToday(), -d * 3)}T00:00:00Z`),
          timeSlot: `${String(8 + i).padStart(2, "0")}:00 - ${String(8 + i).padStart(2, "0")}:30`,
          status: "completed",
        });
      }
    }
    await Appointment.create(docs);
  });

  it("returns one page and the true total, not every row", async () => {
    const total = await Appointment.countDocuments({ clinicId: world.clinicA.id });
    const page = await listAppointments(world.adminA, { page: 1, limit: 10 });
    expect(page.items).toHaveLength(10);
    expect(page.total).toBe(total);
    expect(page.totalPages).toBe(Math.ceil(total / 10));
  });

  it("moves a page number past the end back to the last page", async () => {
    const page = await listAppointments(world.adminA, { page: 999, limit: 10 });
    expect(page.page).toBe(page.totalPages);
    expect(page.items.length).toBeGreaterThan(0);
  });

  it("pages do not overlap", async () => {
    const one = await listAppointments(world.adminA, { page: 1, limit: 10 });
    const two = await listAppointments(world.adminA, { page: 2, limit: 10 });
    const ids = new Set(one.items.map((a) => String(a._id)));
    expect(two.items.some((a) => ids.has(String(a._id)))).toBe(false);
  });

  it("shows a doctor only their own appointments", async () => {
    const page = await listAppointments(world.doctorA2, { page: 1, limit: 50 });
    expect(page.items.every((a) => String((a.doctorId as { _id: unknown })._id) === world.doctorA2.userId)).toBe(true);
  });

  it("shows a patient only their own appointments", async () => {
    const p2 = world.patients[1];
    const page = await listAppointments(p2, { page: 1, limit: 50 });
    expect(page.total).toBeGreaterThan(0);
    expect(page.items.every((a) => String((a.patientId as { _id: unknown })._id) === p2.userId)).toBe(true);
  });

  it("lists upcoming soonest first and past newest first", async () => {
    const upcoming = await listAppointments(world.adminA, { page: 1, limit: 50, scope: "upcoming" });
    const times = upcoming.items.map((a) => new Date(a.startsAt).getTime());
    expect(times).toEqual([...times].sort((a, b) => a - b));
    expect(times.every((t) => t >= Date.now())).toBe(true);

    const past = await listAppointments(world.adminA, { page: 1, limit: 50, scope: "past" });
    const pastTimes = past.items.map((a) => new Date(a.startsAt).getTime());
    expect(pastTimes).toEqual([...pastTimes].sort((a, b) => b - a));
  });

  it("filters by status, including 'active'", async () => {
    const done = await listAppointments(world.adminA, { page: 1, limit: 50, status: "completed" });
    expect(done.total).toBe(24);
    const active = await listAppointments(world.adminA, { page: 1, limit: 50, status: "active" });
    expect(active.items.every((a) => a.status === "pending" || a.status === "confirmed")).toBe(true);
  });

  it("searches by name, and treats regex characters as plain text", async () => {
    const found = await listAppointments(world.adminA, { page: 1, limit: 50, q: "Patient 2" });
    expect(found.total).toBeGreaterThan(0);
    expect(found.items.every((a) => (a.patientId as { name: string }).name === "Patient 2")).toBe(true);

    const odd = await listAppointments(world.adminA, { page: 1, limit: 50, q: "(.*" });
    expect(odd.total).toBe(0);
  });

  it("gives a role with no scope nothing", async () => {
    const page = await listAppointments({ userId: world.adminA.userId, role: "receptionist", clinicId: world.clinicA.id }, { page: 1, limit: 10 });
    expect(page.items).toHaveLength(0);
  });
});

describe("doctor hours and doctor choice", () => {
  /** The first day on `dow` (0 = Sunday) from two weeks out, clear of the bookings above. */
  const nextOn = (dow: number) => {
    let day = workingDay(10);
    while (weekday(day) !== dow) day = addDays(day, 1);
    return day;
  };
  const any = (patient: Actor, date: string, timeSlot: string) =>
    createAppointment({ patientId: patient.userId, clinicId: world.clinicA.id, doctorId: "any", date, timeSlot }, patient);

  beforeAll(async () => {
    // Doctor A2 works Tuesdays and Thursdays, 09:00 to 12:00.
    await User.updateOne({ _id: world.doctorA2.userId }, { $set: { schedule: { workingDays: [2, 4], startTime: "09:00", endTime: "12:00" } } });
  });

  it("books a doctor only inside their own days and hours", async () => {
    const p4 = world.patients[3];
    expect(await statusOf(book(p4, world.doctorA2, nextOn(1), "09:00 - 09:30"))).toBe(422); // Monday: off
    expect(await statusOf(book(p4, world.doctorA2, nextOn(2), "12:00 - 12:30"))).toBe(422); // after 12:00
    expect(await statusOf(book(p4, world.doctorA2, nextOn(2), "11:30 - 12:00"))).toBe(200); // the last slot
  });

  it("books 'any available doctor' with a free doctor, and says who", async () => {
    const [p1, p2, p3] = world.patients;
    const day = nextOn(2);
    // Both at once: one doctor is taken, and the other booking moves to the next free doctor.
    const [first, second] = await Promise.all([any(p1, day, "10:00 - 10:30"), any(p2, day, "10:00 - 10:30")]);
    expect(String(first.appointment.doctorId)).not.toBe(String(second.appointment.doctorId));
    expect([first.doctorName, second.doctorName].sort()).toEqual(["Doctor A1", "Doctor A2"]);

    // Both doctors are now taken at that time.
    expect(await statusOf(any(p3, day, "10:00 - 10:30"))).toBe(409);
    // Doctor A2 is off on Mondays, so only Doctor A1 can take this one.
    expect((await any(p3, nextOn(1), "14:00 - 14:30")).doctorName).toBe("Doctor A1");
  });

  it("keeps a patient with a doctor to that doctor", async () => {
    const p1 = world.patients[0];
    await User.updateOne({ _id: p1.userId }, { $set: { preferredDoctorId: world.doctorA1.userId } });
    const day = nextOn(4);

    expect(await statusOf(book(p1, world.doctorA2, day, "09:00 - 09:30"))).toBe(403);
    expect(await statusOf(any(p1, day, "09:00 - 09:30"))).toBe(403);
    // Doctor A2 cannot book them either: they are Doctor A1's patient.
    expect(await statusOf(book(p1, world.doctorA2, day, "09:00 - 09:30", world.doctorA2))).toBe(404);
    expect(await statusOf(book(p1, world.doctorA1, day, "09:00 - 09:30"))).toBe(200);
  });
});
