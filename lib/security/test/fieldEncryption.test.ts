// @vitest-environment node
import { afterEach, describe, expect, it, vi } from "vitest";

const KEY = Buffer.alloc(32, 7).toString("base64");

/** A fresh copy of the module, so each test reads the key it set. */
async function load(key: string | undefined = KEY) {
  vi.resetModules();
  vi.stubEnv("FIELD_ENCRYPTION_KEY", key as string);
  return import("../fieldEncryption");
}

afterEach(() => vi.unstubAllEnvs());

describe("field encryption", () => {
  it("round-trips text, emoji and Yoruba marks, with a new IV each time", async () => {
    const { encryptField, decryptField, isEncrypted } = await load();
    const text = "Malaria. Àyà ń dùn 😀";
    const a = encryptField(text, "diagnosis");
    const b = encryptField(text, "diagnosis");
    expect(isEncrypted(a)).toBe(true);
    expect(a).not.toContain("Malaria");
    expect(a).not.toBe(b);
    expect(decryptField(a, "diagnosis")).toBe(text);
    expect(decryptField("", "diagnosis")).toBe("");
  });

  it("refuses a value moved to another field, or changed", async () => {
    const { encryptField, decryptField } = await load();
    const stored = encryptField("Private note", "clinicalNotes");
    expect(() => decryptField(stored, "diagnosis")).toThrow("Could not decrypt the diagnosis field");
    const parts = stored.split(".");
    parts[2] = Buffer.from("tampered").toString("base64url");
    expect(() => decryptField(parts.join("."), "clinicalNotes")).toThrow("Could not decrypt");
  });

  it("refuses the wrong key", async () => {
    const stored = (await load()).encryptField("Private note", "clinicalNotes");
    const other = await load(Buffer.alloc(32, 9).toString("base64"));
    expect(() => other.decryptField(stored, "clinicalNotes")).toThrow("Could not decrypt");
  });

  it("reads old plain text as it is, and never wraps a value twice", async () => {
    const { encryptField, decryptField } = await load();
    expect(decryptField("Written before encryption", "diagnosis")).toBe("Written before encryption");
    const once = encryptField("x", "diagnosis");
    expect(encryptField(once, "diagnosis")).toBe(once);
  });

  it("fails closed without a valid 32-byte key", async () => {
    const missing = await load("");
    expect(() => missing.encryptField("x", "diagnosis")).toThrow("FIELD_ENCRYPTION_KEY");
    const short = await load(Buffer.alloc(16).toString("base64"));
    expect(() => short.encryptField("x", "diagnosis")).toThrow("FIELD_ENCRYPTION_KEY");
  });
});
