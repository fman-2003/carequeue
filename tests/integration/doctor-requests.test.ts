import { beforeAll, describe, expect, it } from "vitest";
import DoctorRequest from "@/lib/models/DoctorRequest";
import Notification, { type INotification } from "@/lib/models/Notification";
import User from "@/lib/models/User";
import { cancelAsPatient, createAppointment } from "@/lib/services/appointment.service";
import {
  expireDoctorRequests,
  getDoctorStatus,
  removeDoctor,
  requestDoctor,
  respondToDoctorRequest,
  withdrawRequest,
} from "@/lib/services/doctor-request.service";
import { respondToNotification } from "@/lib/services/notification-actions";
import { DOCTOR_DECLINE_REASONS } from "@/lib/constants";
import { itemFor, seedTwoClinics, statusOf, workingDay } from "./fixtures";

/*
 * A patient asks for a doctor; the doctor accepts, or declines with a
 * reason, within a few days. Tests run in order and share the patients.
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

beforeAll(async () => {
  world = await seedTwoClinics();
});

const doctorOf = async (patientId: string) =>
  String((await User.findById(patientId).select("preferredDoctorId").lean<{ preferredDoctorId?: unknown }>())!.preferredDoctorId ?? null);
const requestStatus = async (id: unknown) => (await DoctorRequest.findById(id).lean<{ status: string }>())!.status;
const reload = async (id: unknown) => (await Notification.findById(id).lean<INotification>())!;

describe("doctor requests", () => {
  it("lets a doctor accept from their notification", async () => {
    const patient = world.patients[0];
    const { request } = await requestDoctor(patient.userId, world.doctorA1.userId);

    const status = await getDoctorStatus(patient.userId);
    expect(status.doctor).toBeNull();
    expect(status.pending).toMatchObject({ doctorName: "Doctor A1" });

    const item = await itemFor(world.doctorA1.userId, "doctor_request", request._id);
    expect(item).toMatchObject({ kind: "action", state: "open" });
    expect(item.actions.map((a) => a.id)).toEqual(["ACCEPT", "DECLINE"]);

    const { message } = await respondToNotification(world.doctorA1.userId, String(item._id), "ACCEPT", { via: "whatsapp" });
    expect(message).toMatch(/is now your patient/);
    expect(await doctorOf(patient.userId)).toBe(world.doctorA1.userId);
    expect(await requestStatus(request._id)).toBe("accepted");
    expect((await reload(item._id)).outcome).toMatchObject({ action: "ACCEPT", via: "whatsapp" });
    await itemFor(patient.userId, "doctor_request_accepted");
    expect((await getDoctorStatus(patient.userId)).doctor).toMatchObject({ name: "Doctor A1" });
  });

  it("refuses asking for one's own doctor, or a doctor at another clinic", async () => {
    const patient = world.patients[0];
    expect(await statusOf(requestDoctor(patient.userId, world.doctorA1.userId))).toBe(409);
    expect(await statusOf(requestDoctor(patient.userId, world.doctorB1.userId))).toBe(404);
  });

  it("keeps one waiting request: a new one replaces the old", async () => {
    const patient = world.patients[1];
    const first = await requestDoctor(patient.userId, world.doctorA1.userId);
    const firstItem = await itemFor(world.doctorA1.userId, "doctor_request", first.request._id);
    expect(await statusOf(requestDoctor(patient.userId, world.doctorA1.userId))).toBe(409);

    await requestDoctor(patient.userId, world.doctorA2.userId);
    expect(await requestStatus(first.request._id)).toBe("cancelled");
    expect(await DoctorRequest.countDocuments({ patientId: patient.userId, status: "pending" })).toBe(1);

    // Doctor A1's buttons stop working.
    expect((await reload(firstItem._id)).outcome).toMatchObject({ action: "WITHDRAW", actorRole: "patient" });
    expect(await statusOf(respondToNotification(world.doctorA1.userId, String(firstItem._id), "ACCEPT", { via: "app" }))).toBe(409);
  });

  it("needs a known reason to decline, and the patient sees it", async () => {
    const patient = world.patients[1];
    const pending = await DoctorRequest.findOne({ patientId: patient.userId, status: "pending" }).lean<{ _id: unknown }>();
    const id = String(pending!._id);

    expect(await statusOf(respondToDoctorRequest(id, world.doctorA2.userId, "DECLINE"))).toBe(422);
    // A name every object has, so `reason in REASONS` would have let it through.
    expect(await statusOf(respondToDoctorRequest(id, world.doctorA2.userId, "DECLINE", { reason: "toString" }))).toBe(422);
    // Only the doctor asked can answer.
    expect(await statusOf(respondToDoctorRequest(id, world.doctorA1.userId, "ACCEPT"))).toBe(404);

    const item = await itemFor(world.doctorA2.userId, "doctor_request", id);
    expect(await statusOf(respondToNotification(world.doctorA2.userId, String(item._id), "DECLINE", { via: "app" }))).toBe(422);
    // A refused answer leaves the buttons working.
    expect((await reload(item._id)).state).toBe("open");

    await respondToNotification(world.doctorA2.userId, String(item._id), "DECLINE", { via: "app", reason: "too_many_patients" });
    expect(await requestStatus(id)).toBe("declined");

    const reason = DOCTOR_DECLINE_REASONS.too_many_patients;
    expect((await reload(item._id)).outcome).toMatchObject({ action: "DECLINE", reason: reason.short });
    const status = await getDoctorStatus(patient.userId);
    expect(status.pending).toBeNull();
    expect(status.lastAnswer).toMatchObject({ status: "declined", doctorName: "Doctor A2", reason: reason.text });
    expect((await itemFor(patient.userId, "doctor_request_declined")).body).toContain(reason.text);

    expect(await statusOf(respondToNotification(world.doctorA2.userId, String(item._id), "ACCEPT", { via: "whatsapp" }))).toBe(409);
  });

  it("blocks a switch while the patient has a visit with another doctor", async () => {
    const patient = world.patients[0]; // Doctor A1's patient.
    const { appointment } = await createAppointment(
      { patientId: patient.userId, clinicId: world.clinicA.id, doctorId: world.doctorA1.userId, date: workingDay(3), timeSlot: "09:00 - 09:30" },
      patient,
    );

    const blocked = requestDoctor(patient.userId, world.doctorA2.userId);
    await expect(blocked).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/^You have a visit with Dr\. Doctor A1 on .+ Cancel it first/),
    });

    await cancelAsPatient(String(appointment._id), patient.userId);
    expect(await statusOf(requestDoctor(patient.userId, world.doctorA2.userId))).toBe(200);
  });

  it("pauses booking while a request waits, until it is withdrawn", async () => {
    const patient = world.patients[0]; // Waiting for Doctor A2 (above).
    const book = (timeSlot: string, by = patient) =>
      createAppointment(
        { patientId: patient.userId, clinicId: world.clinicA.id, doctorId: world.doctorA1.userId, date: workingDay(4), timeSlot },
        by,
      );

    expect(await statusOf(book("09:00 - 09:30"))).toBe(409);
    // Their doctor cannot book for them either.
    expect(await statusOf(book("09:00 - 09:30", world.doctorA1))).toBe(409);

    await withdrawRequest(patient.userId);
    expect(await statusOf(withdrawRequest(patient.userId))).toBe(404);
    expect(await statusOf(book("09:00 - 09:30"))).toBe(200);
  });

  it("cancels an accept when the patient has left the clinic", async () => {
    const patient = world.patients[2];
    const { request } = await requestDoctor(patient.userId, world.doctorA2.userId);
    await User.updateOne({ _id: patient.userId }, { $set: { clinicId: world.clinicB.id } });

    await expect(respondToDoctorRequest(String(request._id), world.doctorA2.userId, "ACCEPT")).rejects.toMatchObject({ status: 409 });
    expect(await requestStatus(request._id)).toBe("cancelled");
    expect(await doctorOf(patient.userId)).toBe("null");

    await User.updateOne({ _id: patient.userId }, { $set: { clinicId: world.clinicA.id } });
  });

  it("ends a request with no answer in time, and tells the patient", async () => {
    const patient = world.patients[3];
    const { request } = await requestDoctor(patient.userId, world.doctorA1.userId);
    const item = await itemFor(world.doctorA1.userId, "doctor_request", request._id);
    await DoctorRequest.updateOne({ _id: request._id }, { $set: { expiresAt: new Date(Date.now() - 1000) } });

    expect(await expireDoctorRequests()).toBeGreaterThanOrEqual(1);
    expect(await requestStatus(request._id)).toBe("expired");
    expect((await reload(item._id)).outcome!.action).toBe("EXPIRE");
    await itemFor(patient.userId, "doctor_request_expired");
    expect((await getDoctorStatus(patient.userId)).lastAnswer).toMatchObject({ status: "expired", doctorName: "Doctor A1" });

    // Too late to accept.
    expect(await statusOf(respondToDoctorRequest(String(request._id), world.doctorA1.userId, "ACCEPT"))).toBe(409);
  });

  it("lets two requests sent at once leave only one waiting", async () => {
    const patient = world.patients[3];
    const results = await Promise.allSettled([
      requestDoctor(patient.userId, world.doctorA1.userId),
      requestDoctor(patient.userId, world.doctorA2.userId),
    ]);
    expect(results.some((r) => r.status === "fulfilled")).toBe(true);
    expect(await DoctorRequest.countDocuments({ patientId: patient.userId, status: "pending" })).toBe(1);
    await withdrawRequest(patient.userId);
  });

  it("'No preferred doctor' clears the doctor and tells them", async () => {
    const patient = world.patients[0]; // Doctor A1's patient.
    await removeDoctor(patient.userId);
    expect(await doctorOf(patient.userId)).toBe("null");
    await itemFor(world.doctorA1.userId, "patient_left");
  });
});
