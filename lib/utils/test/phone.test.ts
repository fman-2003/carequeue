import { describe, expect, it } from "vitest";
import { phoneVariants, toE164, waId } from "../phone";

describe("phone numbers", () => {
  it("turns a local Nigerian mobile number into +234", () => {
    expect(toE164("08031234567")).toBe("+2348031234567");
    expect(toE164(" 07061234567 ")).toBe("+2347061234567");
    expect(toE164("09121234567")).toBe("+2349121234567");
  });

  it("leaves other values as they are, only trimmed", () => {
    expect(toE164("+2348031234567")).toBe("+2348031234567");
    expect(toE164(" +447700900123 ")).toBe("+447700900123");
    // Not a mobile pattern (landline prefix): not guessed at.
    expect(toE164("01234567890")).toBe("01234567890");
    expect(toE164("")).toBe("");
  });

  it("gives WhatsApp the digits only", () => {
    expect(waId("08031234567")).toBe("2348031234567");
    expect(waId("+2348031234567")).toBe("2348031234567");
  });

  it("lists every saved form of a number", () => {
    const forms = ["+2348031234567", "08031234567", "2348031234567"];
    expect(phoneVariants("+2348031234567")).toEqual(forms);
    expect(phoneVariants("08031234567")).toEqual(forms);
    // As WhatsApp sends it: digits with no "+".
    expect(phoneVariants("2348031234567")).toEqual(forms);
  });

  it("does not invent local forms for a foreign number", () => {
    expect(phoneVariants("+447700900123")).toEqual(["+447700900123"]);
  });
});
