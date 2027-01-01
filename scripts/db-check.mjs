/*
 * Checks a MongoDB connection string before it goes into Vercel or GitHub.
 *
 *   npm run db:check
 *
 * Reads DB_CHECK_URI from .env.local (falls back to MONGODB_URI). It signs
 * in, then tries a read, an update and a delete on the users collection.
 * The update and delete match no document, so nothing changes: they only
 * prove the user has the right. It never prints the string or its password.
 */
import mongoose from "mongoose";

const uri = process.env.DB_CHECK_URI || process.env.MONGODB_URI;
if (!uri) {
  console.error("Set DB_CHECK_URI in .env.local to the connection string you want to check.");
  process.exit(1);
}

const nobody = { _id: new mongoose.Types.ObjectId() };
const steps = [
  ["sign in", () => mongoose.connect(uri, { serverSelectionTimeoutMS: 15000, family: 4 })],
  ["read users", () => mongoose.connection.db.collection("users").findOne({}, { projection: { _id: 1 } })],
  ["update right", () => mongoose.connection.db.collection("users").updateOne(nobody, { $set: { _dbCheck: 1 } })],
  ["delete right", () => mongoose.connection.db.collection("users").deleteOne(nobody)],
];

let failed = false;
for (const [name, run] of steps) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (err) {
    // The driver's message names the problem ("bad auth", "not authorized
    // on carequeue to execute command find") and never holds the password.
    console.log(`FAIL  ${name}: ${err.codeName ?? err.name}: ${err.message}`);
    failed = true;
    break;
  }
}

if (!failed) console.log(`All good: database "${mongoose.connection.db.databaseName}".`);
await mongoose.disconnect();
process.exit(failed ? 1 : 0);
