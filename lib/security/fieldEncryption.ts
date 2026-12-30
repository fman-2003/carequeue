import crypto from "node:crypto";
import mongoose, { type Schema } from "mongoose";

/**
 * Field encryption for medical free text. AES-256-GCM: a standard cipher
 * that also detects any change to the stored text (the "auth tag"). Each
 * value gets a fresh random IV, so the same note never looks the same
 * twice. The field's name is mixed in as "additional data", so a value
 * copied into another field fails to decrypt.
 *
 * Stored form: "enc:v1:<iv>.<tag>.<ciphertext>" (base64url). The "v1"
 * leaves room for a new key later. Values without the prefix were written
 * before encryption was turned on; they are read as they are until
 * `npm run db:encrypt` converts them.
 *
 * The key is FIELD_ENCRYPTION_KEY: 32 random bytes in base64. Losing it
 * means losing the notes, so keep a copy somewhere safe (see
 * docs/security/field-encryption.md).
 */

const PREFIX = "enc:v1:";
let cachedKey: Buffer | null = null;

function key(): Buffer {
  if (cachedKey) return cachedKey;
  const raw = process.env.FIELD_ENCRYPTION_KEY;
  const parsed = raw ? Buffer.from(raw, "base64") : null;
  if (!parsed || parsed.length !== 32) {
    throw new Error("FIELD_ENCRYPTION_KEY must be 32 bytes in base64 (see docs/security/field-encryption.md)");
  }
  cachedKey = parsed;
  return parsed;
}

export const isEncrypted = (value: unknown): value is string => typeof value === "string" && value.startsWith(PREFIX);

export function encryptField(plain: string, field: string): string {
  if (isEncrypted(plain)) return plain; // never wrap twice
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(field));
  const data = Buffer.concat([cipher.update(plain, "utf8"), cipher.final()]);
  return PREFIX + [iv, cipher.getAuthTag(), data].map((part) => part.toString("base64url")).join(".");
}

export function decryptField(stored: string, field: string): string {
  if (!isEncrypted(stored)) return stored;
  const [iv, tag, data] = stored.slice(PREFIX.length).split(".").map((part) => Buffer.from(part, "base64url"));
  try {
    const decipher = crypto.createDecipheriv("aes-256-gcm", key(), iv);
    decipher.setAAD(Buffer.from(field));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString("utf8");
  } catch {
    // Wrong key, or the stored text was changed. Only the field name is told: never the text.
    throw new Error(`Could not decrypt the ${field} field`);
  }
}

/**
 * A Mongoose plugin: the listed string fields are encrypted when set and
 * decrypted when read. Setters run on create, insertMany and updates
 * ($set). Getters cover full documents and their JSON; `.lean()` reads
 * skip getters, so a hook after each find decrypts plain objects too.
 * Encrypted fields cannot be searched or sorted on.
 */
export function encryptFields(schema: Schema, fields: readonly string[]) {
  for (const field of fields) {
    schema.path(field).set((value: unknown) => (typeof value === "string" ? encryptField(value, field) : value));
    schema.path(field).get((value: unknown) => (typeof value === "string" ? decryptField(value, field) : value));
  }
  // Getters in JSON, but no extra virtual fields (such as "id") that the app never sent before.
  schema.set("toJSON", { getters: true, virtuals: false });
  schema.set("toObject", { getters: true, virtuals: false });

  const decryptPlain = (result: unknown) => {
    for (const doc of [result].flat()) {
      if (!doc || typeof doc !== "object" || doc instanceof mongoose.Document) continue; // full documents use the getters
      const row = doc as Record<string, unknown>;
      for (const field of fields) if (typeof row[field] === "string") row[field] = decryptField(row[field], field);
    }
  };
  schema.post(["find", "findOne", "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete"], decryptPlain);
}
