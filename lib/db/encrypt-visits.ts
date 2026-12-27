import VisitRecord, { ENCRYPTED_VISIT_FIELDS } from "@/lib/models/VisitRecord";
import { encryptField, isEncrypted } from "@/lib/security/fieldEncryption";

const BATCH = 200;

/** Visit records with any listed field still in plain text (no "enc:v1:" prefix). */
const plainText = { $or: ENCRYPTED_VISIT_FIELDS.map((field) => ({ [field]: { $type: "string", $not: /^enc:v1:/ } })) };

/**
 * Encrypts visit notes written before field encryption was turned on.
 * Uses the raw collection (no Mongoose setters or getters), so values are
 * read and written exactly as stored. Safe to run again: encrypted values
 * are skipped. Returns how many records held plain text before the run.
 */
export async function encryptOldVisitRecords({ checkOnly = false, log = console.log } = {}) {
  const total = await VisitRecord.collection.countDocuments(plainText);
  if (checkOnly || !total) return total;

  const projection = Object.fromEntries(ENCRYPTED_VISIT_FIELDS.map((field) => [field, 1]));
  let done = 0;
  for (;;) {
    const rows = await VisitRecord.collection.find(plainText, { projection }).limit(BATCH).toArray();
    if (!rows.length) break;
    await VisitRecord.collection.bulkWrite(
      rows.map((row) => {
        const $set: Record<string, string> = {};
        for (const field of ENCRYPTED_VISIT_FIELDS) {
          const value = row[field];
          if (typeof value === "string" && !isEncrypted(value)) $set[field] = encryptField(value, field);
        }
        return { updateOne: { filter: { _id: row._id }, update: { $set } } };
      }),
    );
    done += rows.length;
    log(`encrypted ${done} of ${total}`);
  }
  return total;
}
