import { afterAll, beforeAll } from "vitest";
import mongoose from "mongoose";

// Real connection string from .env.local; a throwaway database name.
try {
  process.loadEnvFile(".env.local");
} catch {
  // CI passes the variables directly.
}
process.env.NOTIFICATIONS_DISABLED = "1";
// A test-only key for the encrypted visit fields, unless .env.local has one.
process.env.FIELD_ENCRYPTION_KEY ??= Buffer.from("test-only-key-for-carequeue-test").toString("base64");

const uri = process.env.MONGODB_URI;
// Never the app's own database: these tests delete everything they touch.
const dbName = `carequeue_it_${process.pid}`;

beforeAll(async () => {
  if (!uri) throw new Error("MONGODB_URI is not set");
  if (process.env.NODE_ENV === "production") throw new Error("Refusing to run integration tests in production");

  await mongoose.connect(uri, { dbName, serverSelectionTimeoutMS: 20_000 });
  // lib/db's connectDB() reuses this cached connection instead of opening
  // its own to the app database.
  global.mongooseCache = { conn: mongoose.connection, promise: Promise.resolve(mongoose.connection) };

  const { syncAllIndexes } = await import("@/lib/db/models");
  await syncAllIndexes(() => {});
});

afterAll(async () => {
  // Let background work (notifications, waitlist offers) settle first.
  await new Promise((resolve) => setTimeout(resolve, 500));
  await mongoose.connection.dropDatabase();
  await mongoose.disconnect();
});
