import { beforeAll, describe, expect, it } from "vitest";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import { authorizeAppointment, canDoctorSeePatient, resolvePatientAccess } from "@/lib/auth/access";
import { addDays, lagosToday } from "@/lib/utils/time";
import { seedTwoClinics } from "./fixtures";

/*
 * Who can open a patient's records: their own doctor, or every doctor at
 * the clinic when the patient chose no doctor. A doctor keeps the notes of
 * visits they ran.
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

const asSession = (actor: { userId: string; role: string; clinicId: string }) => ({ ...actor, email: "", sv: 0 });

beforeAll(async () => {
  world = await seedTwoClinics();
  // Patient 1 chose Doctor A1. Patient 2 chose no doctor.
  await User.updateOne({ _id: world.patients[0].userId }, { $set: { preferredDoctorId: world.doctorA1.userId } });
});

describe("record access", () => {
  it("opens a patient's records to their own doctor only", async () => {
    const mine = world.patients[0].userId;
    expect(await canDoctorSeePatient(world.doctorA1.userId, world.clinicA.id, mine)).toBe(true);
    expect(await canDoctorSeePatient(world.doctorA2.userId, world.clinicA.id, mine)).toBe(false);

    const other = await resolvePatientAccess(asSession(world.doctorA2), mine);
    expect(other.patientId).toBeNull();
    expect(other.error?.status).toBe(404);
    expect((await resolvePatientAccess(asSession(world.doctorA1), mine)).error).toBeNull();
  });

  it("opens a patient with no doctor to every doctor at their clinic", async () => {
    const open = world.patients[1].userId;
    expect(await canDoctorSeePatient(world.doctorA1.userId, world.clinicA.id, open)).toBe(true);
    expect(await canDoctorSeePatient(world.doctorA2.userId, world.clinicA.id, open)).toBe(true);
    // Never to another clinic, whichever clinic id is given.
    expect(await canDoctorSeePatient(world.doctorB1.userId, world.clinicB.id, open)).toBe(false);
  });

  it("refuses ids that are not ids", async () => {
    expect(await canDoctorSeePatient(world.doctorA1.userId, world.clinicA.id, { $ne: null })).toBe(false);
    expect(await canDoctorSeePatient(world.doctorA1.userId, undefined, world.patients[1].userId)).toBe(false);
  });

  it("still lets a doctor open the notes of a visit they ran", async () => {
    const patient = world.patients[0].userId; // Doctor A1's patient now.
    const past = await Appointment.create({
      patientId: patient,
      doctorId: world.doctorA2.userId,
      clinicId: world.clinicA.id,
      date: new Date(`${addDays(lagosToday(), -7)}T00:00:00Z`),
      timeSlot: "09:00 - 09:30",
      status: "completed",
    });

    expect((await authorizeAppointment(asSession(world.doctorA2), String(past._id), { clinical: true })).error).toBeNull();
    // Not a doctor who was not there.
    expect((await authorizeAppointment(asSession(world.doctorB1), String(past._id), { clinical: true })).error?.status).toBe(404);
  });
});
