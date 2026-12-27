/**
 * Encrypts visit notes written before field encryption was turned on.
 *
 *   npm run db:encrypt -- --check   count records that still hold plain text
 *   npm run db:encrypt              encrypt them
 *
 * Safe to run more than once. Needs the same FIELD_ENCRYPTION_KEY as the
 * app, and a MONGODB_URI whose user may update documents.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { encryptOldVisitRecords } from "@/lib/db/encrypt-visits";

async function main() {
  await connectDB();
  const checkOnly = process.argv.includes("--check");
  const total = await encryptOldVisitRecords({ checkOnly });
  console.log(checkOnly ? `${total} visit records hold plain text.` : `Done: ${total} records encrypted.`);
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
