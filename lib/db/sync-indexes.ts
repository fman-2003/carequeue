/**
 * npm run db:indexes
 * Run after changing an index in a model. Safe to run any time.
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
