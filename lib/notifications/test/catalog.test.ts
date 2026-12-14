import { describe, expect, it } from "vitest";
import { CATALOG, blanks, fill, type CatalogEntry } from "../catalog";
import { readPayload } from "../whatsapp-webhook";
import { reviewTemplate } from "../template-rules";

const entries = Object.entries(CATALOG) as [string, CatalogEntry][];

describe("notification catalog", () => {
  it.each(entries)("%s follows Meta's template rules", (_, entry) => {
    expect(reviewTemplate(entry).mistakes).toEqual([]);
  });

  it.each(entries)("%s has buttons only when it needs an answer", (_, entry) => {
    if (entry.kind === "action") expect(entry.actions?.length).toBeGreaterThan(0);
    // WhatsApp shows at most 3 quick reply buttons in the message itself.
    expect(entry.actions?.length ?? 0).toBeLessThanOrEqual(3);
  });

  it.each(entries)("%s button ids fit the payload the webhook reads back", (_, entry) => {
    for (const action of entry.actions ?? []) {
      expect(readPayload(`652f1a2b3c4d5e6f70819230:${action.id}`)).toMatchObject({ action: action.id });
    }
  });

  it("lists each blank once, in order", () => {
    expect(blanks("Hello {name}, {day} and {name} at {time}")).toEqual(["name", "day", "time"]);
    expect(blanks("No blanks")).toEqual([]);
  });

  it("fills blanks, and never leaves one empty", () => {
    expect(fill("Hello {name}, see you at {time}.", { name: "  Ada ", time: "" })).toBe("Hello Ada, see you at -.");
    expect(fill("Hello {name}.", {})).toBe("Hello -.");
  });
});

describe("reviewTemplate", () => {
  const base: CatalogEntry = { kind: "info", title: "Visit booked", body: "Hello {name}, your visit is booked.", link: "/", whatsapp: true };

  it("passes a good text", () => {
    expect(reviewTemplate(base)).toEqual({ mistakes: [], warnings: [] });
  });

  it("catches what Meta refuses", () => {
    const mistakes = (body: string) => reviewTemplate({ ...base, body }).mistakes;
    expect(mistakes("{name}, your visit is booked.")).toContain("starts with a blank");
    expect(mistakes("Your visit is booked, {name}.")).toContain("ends with a blank");
    expect(mistakes("Hello {name}, {day} works for the visit.")).toContain("has two blanks with no words between them");
    expect(mistakes("Hello {nickname}, your visit is booked.")).toContain("no sample value for {nickname}");
    expect(reviewTemplate({ ...base, actions: [{ id: "OK", label: "x".repeat(26) }] }).mistakes[0]).toMatch(/over 25 characters/);
  });

  it("warns when blanks outweigh the words", () => {
    expect(reviewTemplate({ ...base, body: "Hi {name} at {clinic} on {day} at {time} ok." }).warnings).toHaveLength(1);
  });
});
