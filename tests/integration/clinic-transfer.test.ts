import { beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import User from "@/lib/models/User";
import Appointment from "@/lib/models/Appointment";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import DoctorRequest from "@/lib/models/DoctorRequest";
import { createAppointment, getAppointmentForViewer } from "@/lib/services/appointment.service";
import { getTransferStatus, transferClinic } from "@/lib/services/clinic-transfer.service";
import { createClinic } from "@/lib/services/clinic.service";
import { resolvePatientAccess } from "@/lib/auth/access";
import { PASSWORD, seedTwoClinics, statusOf, workingDay } from "./fixtures";

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

const DAY_MS = 24 * 60 * 60 * 1000;
const asSession = (actor: { userId: string; role: string; clinicId: string }) => ({ ...actor, email: "", sv: 0 });

beforeAll(async () => {
  world = await seedTwoClinics();
});

describe("patient clinic change", () => {
  const input = () => ({
    toClinicId: world.clinicB.id,
    reason: "moved_area" as const,
    consent: true as const,
    password: PASSWORD,
  });

  it("moves the patient, cancels upcoming visits and hands their records to the new clinic", async () => {
    const mover = world.patients[0];
    const { appointment: upcoming } = await createAppointment(
      { patientId: mover.userId, clinicId: world.clinicA.id, doctorId: world.doctorA1.userId, date: workingDay(3), timeSlot: "10:00 - 10:30" },
      mover,
    );
    await User.updateOne({ _id: mover.userId }, { preferredDoctorId: world.doctorA1.userId });
    // A request for another doctor, still waiting (straight in: the visit above would block it).
    const waiting = await DoctorRequest.create({
      patientId: mover.userId,
      doctorId: world.doctorA2.userId,
      clinicId: world.clinicA.id,
      expiresAt: new Date(Date.now() + 3 * DAY_MS),
    });

    expect(await statusOf(transferClinic(mover.userId, { ...input(), password: "not-the-password" }))).toBe(401);

    const result = await transferClinic(mover.userId, input());
    expect(result.cancelledCount).toBe(1);

    const user = await User.findById(mover.userId).lean<{ clinicId: unknown; preferredDoctorId: unknown }>();
    expect(String(user!.clinicId)).toBe(world.clinicB.id);
    expect(user!.preferredDoctorId).toBeNull();
    expect((await Appointment.findById(upcoming._id).lean<{ status: string }>())!.status).toBe("cancelled");
    expect(await ClinicTransfer.countDocuments({ patientId: mover.userId })).toBe(1);
    // The request ends with the move: no doctor at the old clinic can accept it.
    expect((await DoctorRequest.findById(waiting._id).lean<{ status: string }>())!.status).toBe("cancelled");

    // Old clinic: no records, and the name is masked on its booking rows.
    expect((await resolvePatientAccess(asSession(world.doctorA1), mover.userId)).error?.status).toBe(404);
    const row = await getAppointmentForViewer(String(upcoming._id), world.adminA);
    expect((row.patientId as { name: string }).name).toBe("Transferred patient");

    // New clinic: full access.
    expect((await resolvePatientAccess(asSession(world.doctorB1), mover.userId)).error).toBeNull();
  });

  it("refuses a second change within 30 days", async () => {
    const result = transferClinic(world.patients[0].userId, { ...input(), toClinicId: world.clinicA.id });
    expect(await statusOf(result)).toBe(409);
  });

  it("refuses a change while a visit is less than 24 hours away", async () => {
    const patient = world.patients[1];
    // Straight into the collection: booking rules aside, a visit in 3 hours.
    const lagos = new Date(Date.now() + 60 * 60_000 + 3 * 60 * 60_000);
    const hour = String(lagos.getUTCHours()).padStart(2, "0");
    await Appointment.create({
      patientId: patient.userId,
      doctorId: world.doctorA2.userId,
      clinicId: world.clinicA.id,
      date: new Date(`${lagos.toISOString().slice(0, 10)}T00:00:00Z`),
      timeSlot: `${hour}:00 - ${hour}:30`,
      status: "confirmed",
    });

    const status = await getTransferStatus(patient.userId);
    expect(status.canTransfer).toBe(false);
    expect(await statusOf(transferClinic(patient.userId, input()))).toBe(409);
  });

  it("allows at most 2 changes in 12 months", async () => {
    const patient = world.patients[2];
    const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
    await ClinicTransfer.collection.insertMany(
      [200, 40].map((days) => ({
        patientId: new mongoose.Types.ObjectId(patient.userId),
        fromClinicId: new mongoose.Types.ObjectId(world.clinicB.id),
        toClinicId: new mongoose.Types.ObjectId(world.clinicA.id),
        reason: "moved_area",
        consentAt: ago(days),
        cancelledAppointmentIds: [],
        createdAt: ago(days),
      })),
    );

    const status = await getTransferStatus(patient.userId);
    expect(status.changesLeft).toBe(0);
    expect(status.canTransfer).toBe(false);
    expect(await statusOf(transferClinic(patient.userId, input()))).toBe(409);
  });

  it("refuses doctors, who keep their clinic for good", async () => {
    expect(await statusOf(transferClinic(world.doctorA1.userId, input()))).toBe(403);
  });

  it("refuses moving to the clinic the patient is already at", async () => {
    const patient = world.patients[3];
    expect(await statusOf(transferClinic(patient.userId, { ...input(), toClinicId: world.clinicA.id }))).toBe(409);
  });
});

describe("admin clinic creation", () => {
  const clinicInput = (email: string) =>
    ({
      name: "New Clinic",
      address: "Somewhere",
      phone: "+2340000000009",
      email,
      state: "Oyo",
      lga: "Ibadan North",
      openingTime: "08:00",
      closingTime: "16:00",
      slotDurationMinutes: 30,
      workingDays: [1, 2, 3, 4, 5],
    }) as never;

  it("lets an admin create exactly one clinic, even with two racing requests", async () => {
    const admin = await User.create({ name: "Admin C", email: "admin.c@it.test", password: PASSWORD, role: "admin" });
    const results = await Promise.allSettled([
      createClinic(clinicInput("c1@it.test"), String(admin._id)),
      createClinic(clinicInput("c2@it.test"), String(admin._id)),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("refuses an admin who already has a clinic", async () => {
    expect(await statusOf(createClinic(clinicInput("c3@it.test"), world.adminA.userId))).toBe(403);
  });
});
