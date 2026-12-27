// @vitest-environment node
import { describe, expect, it } from "vitest";
import AgentAuditLog, { AUDIT_KEEP_SECONDS } from "@/lib/models/AgentAuditLog";
import { emergencyText, findEmergency } from "../emergency";

describe("findEmergency", () => {
  it.each([
    "I have chest pain",
    "My CHEST HURTS so bad",
    "my son can't breathe",
    "I cant breathe",
    "she is not breathing",
    "heavy bleeding after delivery",
    "the bleeding won’t stop",
    "my father collapsed",
    "he is having a seizure",
    "I think it's a stroke",
    "I want to die",
    "thinking of suicide",
  ])("finds %j (English)", (text) => {
    expect(findEmergency(text)).toBe("en");
  });

  it.each(["Àyà mi ń dùn", "aya mi n dun", "Mi ò lè mí", "ẹ̀jẹ̀ ń jáde púpọ̀", "Ó dákú", "mo fẹ́ kú", "pàjáwìrì ni"])("finds %j (Yoruba, with or without marks)", (text) => {
    expect(findEmergency(text)).toBe("yo");
  });

  it.each([
    "A morning slot next Tuesday please",
    "Update my emergency contact",
    "What is my blood group?",
    "How does the waitlist work?",
    "Mo fẹ́ rí dókítà ní ọjọ́ Ajé",
  ])("leaves %j alone", (text) => {
    expect(findEmergency(text)).toBeNull();
  });
});

describe("emergencyText", () => {
  it("gives 112, the clinic's phone and whether the doctor was told, in the right language", () => {
    const en = emergencyText("en", { name: "Clinic A", phone: "+2348030000000" }, true);
    expect(en).toContain("call 112");
    expect(en).toContain("Clinic A, +2348030000000");
    expect(en).toContain("let your doctor know");
    expect(emergencyText("en", null, false)).not.toContain("doctor");
    expect(emergencyText("yo", null, true)).toContain("ẹ pe 112");
  });
});

describe("audit log retention", () => {
  it("expires rows after a year", () => {
    const ttl = AgentAuditLog.schema.indexes().find(([, options]) => options?.expireAfterSeconds !== undefined);
    expect(ttl).toEqual([{ createdAt: 1 }, expect.objectContaining({ expireAfterSeconds: AUDIT_KEEP_SECONDS })]);
    expect(AUDIT_KEEP_SECONDS).toBe(365 * 24 * 60 * 60);
  });
});
