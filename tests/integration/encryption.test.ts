import { beforeAll, describe, expect, it } from "vitest";
import mongoose from "mongoose";
import VisitRecord from "@/lib/models/VisitRecord";
import { getVisitRecordByAppointment, getVisitRecords, updateVisitRecord } from "@/lib/services/ehr.service";
import { encryptOldVisitRecords } from "@/lib/db/encrypt-visits";
import { seedTwoClinics } from "./fixtures";

/*
 * Visit notes are stored encrypted, and every way the app reads them
 * (full documents, .lean(), updates, JSON) gets the plain text back.
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

const NOTES = {
  chiefComplaint: "Fever for three days",
  diagnosis: "Malaria",
  clinicalNotes: "PRIVATE-NOTE: watch for anaemia",
  treatmentPlan: "Antimalarial course",
};
const raw = (id: unknown) => VisitRecord.collection.findOne({ _id: id as mongoose.Types.ObjectId });

function record(appointmentId = new mongoose.Types.ObjectId()) {
  return VisitRecord.create({
    appointmentId,
    patientId: world.patients[0].userId,
    doctorId: world.doctorA1.userId,
    clinicId: world.clinicA.id,
    ...NOTES,
    referral: "None",
  });
}

beforeAll(async () => {
  world = await seedTwoClinics();
});

describe("encrypted visit notes", () => {
  it("stores the four fields encrypted and nothing else", async () => {
    const created = await record();
    const stored = await raw(created._id);
    for (const field of Object.keys(NOTES)) expect(stored?.[field]).toMatch(/^enc:v1:/);
    expect(JSON.stringify(stored)).not.toContain("Malaria");
    expect(stored?.referral).toBe("None"); // not on the list
    // The document and its JSON (what a route sends) read as plain text.
    expect(created.diagnosis).toBe("Malaria");
    expect(created.toJSON()).toMatchObject(NOTES);
    expect(created.toJSON()).not.toHaveProperty("id");
  });

  it("decrypts .lean() reads, with and without the doctor's notes", async () => {
    const created = await record();
    const all = await getVisitRecords(world.patients[0].userId);
    expect(all.find((r) => String(r._id) === String(created._id))).toMatchObject(NOTES);
    const forPatient = await getVisitRecords(world.patients[0].userId, { withNotes: false });
    const mine = forPatient.find((r) => String(r._id) === String(created._id));
    expect(mine).toMatchObject({ diagnosis: "Malaria" });
    expect(mine).not.toHaveProperty("clinicalNotes");
    expect(await getVisitRecordByAppointment(String(created.appointmentId))).toMatchObject(NOTES);
  });

  it("encrypts updates too", async () => {
    const created = await record();
    const updated = await updateVisitRecord(String(created.appointmentId), world.doctorA1.userId, { diagnosis: "Typhoid" });
    expect(JSON.parse(JSON.stringify(updated))).toMatchObject({ diagnosis: "Typhoid" });
    expect((await raw(created._id))?.diagnosis).toMatch(/^enc:v1:/);
  });

  it("encrypts records written before encryption, once", async () => {
    const _id = new mongoose.Types.ObjectId();
    await VisitRecord.collection.insertOne({ _id, appointmentId: new mongoose.Types.ObjectId(), patientId: new mongoose.Types.ObjectId(world.patients[1].userId), ...NOTES });
    // Old plain text still reads fine before the migration.
    expect(await VisitRecord.findById(_id).lean()).toMatchObject(NOTES);

    expect(await encryptOldVisitRecords({ checkOnly: true })).toBe(1);
    expect(await encryptOldVisitRecords({ log: () => {} })).toBe(1);
    expect(await encryptOldVisitRecords({ checkOnly: true })).toBe(0);
    expect((await raw(_id))?.clinicalNotes).toMatch(/^enc:v1:/);
    expect(await VisitRecord.findById(_id).lean()).toMatchObject(NOTES);
  });
});
