/**
 * npm run db:indexes
 * Builds every model's indexes and drops the ones a model no longer has.
 * Safe to run any time. CI runs it on each push to main, after all tests
 * pass (the "indexes" job in .github/workflows/ci.yml). Locally it reads
 * .env.local; in CI the MONGODB_URI comes from a secret.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import { syncAllIndexes } from "@/lib/db/models";

async function main() {
  await connectDB();
  await syncAllIndexes();
  await mongoose.disconnect();
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
