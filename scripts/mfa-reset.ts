/**
 * Turns two-step sign-in off for one doctor or admin who lost their phone
 * and their backup codes. It also signs them out everywhere. Their next
 * sign-in asks them to set up a new authenticator app.
 *
 * Check who is asking first, for example by calling them back on a number
 * you already have. Anyone who gets this reset only needs the password.
 *
 *   npm run mfa:reset -- someone@clinic.com          (shows the account)
 *   npm run mfa:reset -- someone@clinic.com --yes    (resets it)
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { resetMfa } from "@/lib/services/mfa.service";

async function main() {
  const email = process.argv.slice(2).find((arg) => !arg.startsWith("--"))?.trim().toLowerCase();
  if (!email) throw new Error("Give the account's email: npm run mfa:reset -- someone@clinic.com");

  await connectDB();
  const user = await User.findOne({ email }).select("name role mfaEnabledAt").lean<{ _id: unknown; name: string; role: string; mfaEnabledAt?: Date | null }>();
  if (!user) throw new Error("No account with that email.");
  console.log(`${user.name} (${user.role}). Two-step sign-in: ${user.mfaEnabledAt ? `on since ${user.mfaEnabledAt.toISOString().slice(0, 10)}` : "not set up"}.`);

  if (!process.argv.includes("--yes")) {
    console.log("Nothing changed. Add --yes to reset it.");
    return;
  }
  await resetMfa(String(user._id));
  console.log("Reset. They are signed out and will set up a new app at their next sign-in.");
}

main()
  .catch((err) => {
    console.error(err instanceof Error ? err.message : err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
