import { beforeAll, describe, expect, it } from "vitest";
import MedicalProfile from "@/lib/models/MedicalProfile";
import { addMedication, removeMedication, upsertMedicalProfile } from "@/lib/services/ehr.service";
import { medicalProfileSchema } from "@/lib/validations/ehr.schema";
import { seedTwoClinics } from "./fixtures";

/*
 * A doctor adds and removes a patient's current medicines from the chart.
 * Each change touches only that list, so the patient's own profile saves
 * and a doctor's edits never overwrite each other.
 */

let patientId: string;

/** The id of the listed medicine whose name matches, any case. */
async function idOf(name: string) {
  const profile = await MedicalProfile.findOne({ patientId }).lean<{ currentMedications: { _id: unknown; name: string }[] }>();
  const found = profile?.currentMedications.find((m) => m.name.toLowerCase() === name.toLowerCase());
  return String(found?._id);
}

beforeAll(async () => {
  const world = await seedTwoClinics();
  patientId = world.patients[2].userId;
});

describe("current medicines", () => {
  it("adds a medicine even before the patient has a profile", async () => {
    expect(await MedicalProfile.exists({ patientId })).toBeNull();
    const list = await addMedication(patientId, { name: "Metformin", dosage: "500 mg", frequency: "Twice a day" });
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ name: "Metformin", dosage: "500 mg", frequency: "Twice a day" });
    expect(String(list[0]._id)).toMatch(/^[0-9a-f]{24}$/);
  });

  it("refuses the same medicine twice, whatever the case", async () => {
    await expect(addMedication(patientId, { name: "metformin", dosage: "1 g", frequency: "Daily" })).rejects.toMatchObject({ status: 409 });
  });

  it("adds a medicine once when two requests arrive together", async () => {
    const both = await Promise.allSettled([
      addMedication(patientId, { name: "Lisinopril", dosage: "10 mg", frequency: "Daily" }),
      addMedication(patientId, { name: "LISINOPRIL", dosage: "10 mg", frequency: "Daily" }),
    ]);
    expect(both.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    expect(both.find((r) => r.status === "rejected")).toMatchObject({ reason: { status: 409 } });

    const after = await removeMedication(patientId, await idOf("lisinopril"));
    expect(after.map((m) => m.name)).toEqual(["Metformin"]);
  });

  it("treats regex characters in a name as plain text", async () => {
    // ".*" would match every name if it reached the query as a pattern.
    const list = await addMedication(patientId, { name: ".*", dosage: "1", frequency: "Daily" });
    expect(list.map((m) => m.name)).toEqual(["Metformin", ".*"]);
    await removeMedication(patientId, await idOf(".*"));
  });

  it("keeps the medicines when the patient saves their own profile", async () => {
    // Even a body that sends an empty list: the profile schema drops the key.
    const body = medicalProfileSchema.parse({ bloodGroup: "O+", allergies: ["Penicillin"], currentMedications: [] });
    expect(body).not.toHaveProperty("currentMedications");
    await upsertMedicalProfile(patientId, body);

    const list = await addMedication(patientId, { name: "Amlodipine", dosage: "5 mg", frequency: "Once a day" });
    expect(list.map((m) => m.name)).toEqual(["Metformin", "Amlodipine"]);
    const profile = await MedicalProfile.findOne({ patientId }).lean<{ bloodGroup: string; allergies: string[] }>();
    expect(profile).toMatchObject({ bloodGroup: "O+", allergies: ["Penicillin"] });
  });

  it("removes one medicine by id, and says so when it is already gone", async () => {
    const metformin = await idOf("Metformin");
    const after = await removeMedication(patientId, metformin);
    expect(after.map((m) => m.name)).toEqual(["Amlodipine"]);
    await expect(removeMedication(patientId, metformin)).rejects.toMatchObject({ status: 404 });
  });
});
