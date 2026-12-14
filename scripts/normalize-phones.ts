/**
 * Rewrites saved phone numbers from the local form ("0803...") to the one
 * form the app now uses, "+234803...", so WhatsApp can reach them and the
 * webhook can find their owner.
 *
 *   npm run db:phones              dry run: shows what would change
 *   npm run db:phones -- --apply   makes the changes
 *
 * One number saved on two accounts in two forms cannot be merged here:
 * both accounts are listed for you to fix by hand, and neither changes.
 * Numbers are shown with only their last 4 digits.
 */
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { toE164 } from "@/lib/utils/phone";

const mask = (phone: string) => `…${phone.slice(-4)}`;

async function main() {
  const apply = process.argv.includes("--apply");
  await connectDB();

  const local = await User.find({ phone: { $regex: /^0/ } })
    .select("_id phone role")
    .lean<{ _id: unknown; phone: string; role: string }[]>();

  let changed = 0;
  const twice: string[] = [];
  const skipped: string[] = [];

  for (const user of local) {
    const next = toE164(user.phone);
    if (next === user.phone) {
      skipped.push(`${user._id} (${user.role}) ${mask(user.phone)}: not a Nigerian mobile number`);
      continue;
    }
    const other = await User.findOne({ phone: next, _id: { $ne: user._id } }).select("_id role").lean<{ _id: unknown; role: string }>();
    if (other) {
      twice.push(`${mask(next)}: account ${user._id} (${user.role}) and account ${other._id} (${other.role})`);
      continue;
    }
    if (apply) {
      try {
        // Only while the number is still the old one.
        const result = await User.updateOne({ _id: user._id, phone: user.phone }, { $set: { phone: next } });
        changed += result.modifiedCount;
      } catch (err) {
        if ((err as { code?: number }).code !== 11000) throw err;
        twice.push(`${mask(next)}: account ${user._id} (${user.role}) and another account saved it just now`);
      }
    } else {
      changed++;
    }
  }

  console.log(`${local.length} numbers in the local form. ${apply ? "Changed" : "Would change"}: ${changed}.`);
  if (twice.length) {
    console.log(`\nSaved on two accounts (${twice.length}). Remove the number from one of them, then run this again:`);
    for (const line of twice) console.log(`  ${line}`);
  }
  if (skipped.length) {
    console.log(`\nLeft as they are (${skipped.length}):`);
    for (const line of skipped) console.log(`  ${line}`);
  }
  if (!apply && changed) console.log("\nThis was a dry run. Add --apply to make the changes: npm run db:phones -- --apply");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => mongoose.disconnect());
