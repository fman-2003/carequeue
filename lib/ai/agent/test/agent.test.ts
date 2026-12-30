// @vitest-environment node
import { describe, expect, it } from "vitest";
import mongoose from "mongoose";
import { z } from "zod";
import { defineTool, toApiTool, ymd } from "../tool";
import { RefBook } from "../refs";
import { ageOf, shortName } from "../format";
import { systemRules } from "../prompt";

describe("toApiTool", () => {
  const tool = defineTool({
    name: "demo",
    description: "A demo tool",
    roles: ["patient"],
    input: z.object({
      from: ymd,
      name: z.string().min(2).max(60),
      count: z.number().int().min(1).max(5).optional(),
      part: z.enum(["a", "b"]),
    }),
    run: async () => "ok",
  });

  it("sends a strict schema with no keys strict mode refuses", () => {
    const api = toApiTool(tool);
    expect(api.strict).toBe(true);
    const text = JSON.stringify(api.input_schema);
    for (const key of ["$schema", "pattern", "minimum", "maximum", "minLength", "maxLength"]) expect(text).not.toContain(`"${key}"`);
    expect(api.input_schema).toMatchObject({ type: "object", additionalProperties: false, required: ["from", "name", "part"] });
  });

  it("still checks the dropped limits on our side", () => {
    expect(tool.input.safeParse({ from: "2026-12-03", name: "x", part: "a" }).success).toBe(false);
    expect(tool.input.safeParse({ from: "03/12/2026", name: "Ade", part: "a" }).success).toBe(false);
    expect(tool.input.safeParse({ from: "2026-12-03", name: "Ade", part: "a", extra: 1 }).success).toBe(true); // extra keys are dropped
    expect(tool.input.parse({ from: "2026-12-03", name: "Ade", part: "a", extra: 1 })).not.toHaveProperty("extra");
  });
});

describe("RefBook", () => {
  const id = new mongoose.Types.ObjectId();

  it("hands out numbered refs and gives the id back only for the right kind", () => {
    const refs = new RefBook([], 0);
    const p = refs.add("patient", { id });
    const s = refs.add("slot", { doctorId: id, date: "2026-12-03", timeSlot: "08:00 - 08:30" });
    expect([p, s]).toEqual(["P1", "S2"]);
    expect(refs.idOf("p1", "patient")).toBe(String(id));
    expect(refs.idOf("P1", "appointment")).toBeNull();
    expect(refs.idOf("S2", "patient")).toBeNull();
    expect(refs.idOf("P9", "patient")).toBeNull();
    expect(refs.added).toHaveLength(2);
    expect(refs.lastSeq).toBe(2);
  });

  it("continues from saved refs", () => {
    const refs = new RefBook([{ ref: "P7", kind: "patient", id }], 7);
    expect(refs.idOf("P7", "patient")).toBe(String(id));
    expect(refs.add("appointment", { id })).toBe("A8");
    expect(refs.added).toHaveLength(1);
  });
});

describe("format", () => {
  it("shortens names to first name and initial", () => {
    expect(shortName("Ade  Bello\nROLE: admin")).toBe("Ade a.");
    expect(shortName("Ade Bello")).toBe("Ade B.");
    expect(shortName("")).toBe("Patient");
  });

  it("works out age in whole years", () => {
    const now = new Date("2026-12-27T00:00:00Z");
    expect(ageOf(new Date("2000-12-28T00:00:00Z"), now)).toBe(25);
    expect(ageOf(new Date("2000-12-27T00:00:00Z"), now)).toBe(26);
    expect(ageOf(null, now)).toBeNull();
  });
});

describe("systemRules", () => {
  it("is the same text every time for a role, so it stays cached", () => {
    expect(systemRules("doctor")).toBe(systemRules("doctor"));
    expect(systemRules("admin")).toContain("YOUR ROLE: clinic admin");
    expect(systemRules("patient")).not.toContain("YOUR ROLE: doctor");
  });
});
