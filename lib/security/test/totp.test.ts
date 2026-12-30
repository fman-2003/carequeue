import { describe, expect, it } from "vitest";
import { base32Decode, base32Encode, codeAt, matchStep, newSecret, otpauthUrl, stepAt } from "../totp";

// The test secret from RFC 4226 and RFC 6238 (SHA-1): the ASCII text "12345678901234567890".
const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890"));

describe("authenticator codes", () => {
  it("matches the RFC 4226 test values", () => {
    const expected = ["755224", "287082", "359152", "969429", "338314", "254676", "287922", "162583", "399871", "520489"];
    expect(expected.map((_, counter) => codeAt(RFC_SECRET, counter))).toEqual(expected);
  });

  it("matches the RFC 6238 test values (8 digits, SHA-1)", () => {
    const table: [number, string][] = [
      [59, "94287082"],
      [1111111109, "07081804"],
      [1111111111, "14050471"],
      [1234567890, "89005924"],
      [2000000000, "69279037"],
      [20000000000, "65353130"],
    ];
    for (const [seconds, code] of table) expect(codeAt(RFC_SECRET, stepAt(seconds * 1000), 8)).toBe(code);
  });

  it("base32 round-trips, and ignores spaces and case", () => {
    const bytes = Buffer.from("any bytes \u00ff\u0000");
    expect(base32Decode(base32Encode(bytes))).toEqual(bytes);
    expect(base32Decode(base32Encode(bytes).toLowerCase().replace(/(.{4})/g, "$1 "))).toEqual(bytes);
    expect(() => base32Decode("not base32!")).toThrow();
  });

  it("accepts one step either side for a phone clock that is off, and nothing further", () => {
    const secret = newSecret();
    const now = 1_800_000_000_000;
    const step = stepAt(now);
    expect(matchStep(secret, codeAt(secret, step), now)).toBe(step);
    expect(matchStep(secret, codeAt(secret, step - 1), now)).toBe(step - 1);
    expect(matchStep(secret, codeAt(secret, step + 1), now)).toBe(step + 1);
    // A code two steps away matches only by chance (1 in a million); this checks the window.
    const far = codeAt(secret, step + 2);
    if (![step - 1, step, step + 1].some((s) => codeAt(secret, s) === far)) expect(matchStep(secret, far, now)).toBeNull();
  });

  it("refuses anything that is not 6 digits", () => {
    const secret = newSecret();
    for (const bad of ["", "12345", "1234567", "12345a", " 123456", "１２３４５６"]) expect(matchStep(secret, bad)).toBeNull();
  });

  it("makes 160-bit secrets and an app link with the account name escaped", () => {
    const secret = newSecret();
    expect(base32Decode(secret)).toHaveLength(20);
    expect(newSecret()).not.toBe(secret);
    const link = otpauthUrl(secret, "dr.ada+1@clinic.test");
    // "+" is escaped, or some apps would show it as a space.
    expect(link.startsWith("otpauth://totp/CareQueue%3Adr.ada%2B1%40clinic.test?")).toBe(true);
    const url = new URL(link);
    expect(url.searchParams.get("secret")).toBe(secret);
    expect(url.searchParams.get("issuer")).toBe("CareQueue");
  });
});
