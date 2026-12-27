import { describe, expect, it } from "vitest";
import { cutText, doctorTitle, oneLine, withoutTitle } from "../text";

describe("oneLine", () => {
  it("joins lines and squeezes spaces", () => {
    expect(oneLine("  Ada\n\nOkafor \t Jr ")).toBe("Ada Okafor Jr");
  });

  it("cuts to the limit", () => {
    expect(oneLine("x".repeat(100))).toHaveLength(60);
    expect(oneLine("abcdef", 3)).toBe("abc");
  });

  it("drops invisible characters that could hide or reorder text", () => {
    expect(oneLine("Ad\u200Be\u202E Okafor\uFEFF")).toBe("Ade Okafor");
  });

  it("never cuts an emoji in half", () => {
    expect(cutText("Ade 😀", 5)).toBe("Ade ");
    expect(cutText("Ade 😀", 6)).toBe("Ade 😀");
    expect(oneLine("Ade 😀 Bello", 5)).toBe("Ade ");
  });
});

describe("doctor titles", () => {
  it("adds the title once, whatever the name was typed with", () => {
    expect(doctorTitle("Ada Bello")).toBe("Dr. Ada Bello");
    expect(doctorTitle("Dr. Ada Bello")).toBe("Dr. Ada Bello");
    expect(doctorTitle("dr ada bello")).toBe("Dr. ada bello");
    expect(doctorTitle("DR.  Ada")).toBe("Dr. Ada");
  });

  it("leaves names that only start with the letters alone", () => {
    expect(withoutTitle("Drake Obi")).toBe("Drake Obi");
    expect(doctorTitle("Dre Obi")).toBe("Dr. Dre Obi");
  });

  it("uses the fallback with no name", () => {
    expect(doctorTitle(undefined)).toBe("your doctor");
    expect(doctorTitle("   ")).toBe("your doctor");
    expect(doctorTitle(null, "another doctor")).toBe("another doctor");
  });

  it("keeps a name that is only the title", () => {
    expect(withoutTitle("Dr.")).toBe("Dr.");
  });
});
