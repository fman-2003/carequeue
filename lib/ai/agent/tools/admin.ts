import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import InviteCode from "@/lib/models/InviteCode";
import User from "@/lib/models/User";
import { getAnalytics, type AdminAnalytics } from "@/lib/services/analytics.service";
import { TRANSFER_REASON_LABELS, type TransferReason } from "@/lib/constants";
import { buttonReady, defineTool, range, ToolError } from "../tool";
import { nameOf, percent, shortDay, ymdOf } from "../format";

const ADMIN = ["admin"] as const;

/**
 * Admins run scheduling and see no clinical content (lib/auth/access.ts).
 * Their tool returns numbers only. Patients who moved to another clinic
 * appear only as counts and reason totals: never a name, id, date, note
 * or any other detail, whatever the admin asks.
 */
export const getClinicStats = defineTool({
  name: "get_clinic_stats",
  description:
    "The clinic's numbers for a period: patients and doctors now, bookings and rates, each doctor's figures, today's counts, " +
    "the waitlist, and how many patients joined from or moved to other clinics (counts and reasons only). " +
    "Call this for any question about the clinic's figures.",
  roles: ADMIN,
  input: z.object({ range }),
  async run({ range }, { user }) {
    if (!user.clinicId) throw new ToolError("This admin has not set up a clinic yet.");
    await connectDB();
    const clinicId = new mongoose.Types.ObjectId(user.clinicId);

    const [stats, patients, doctors, movedOut] = await Promise.all([
      getAnalytics({ userId: user.userId, role: "admin", clinicId: user.clinicId }, range) as Promise<AdminAnalytics>,
      User.countDocuments({ role: "patient", clinicId }),
      User.countDocuments({ role: "doctor", clinicId }),
      // All-time moves out, grouped by the reason picked from a fixed list.
      // The free-text note is never read.
      ClinicTransfer.aggregate<{ _id: TransferReason; count: number }>([
        { $match: { fromClinicId: clinicId } },
        { $group: { _id: "$reason", count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
    ]);

    const k = stats.kpis;
    const both = (key: keyof typeof k, asPercent = true) =>
      asPercent ? `${percent(k[key].value)} (before: ${percent(k[key].previous)})` : `${k[key].value ?? 0} (before: ${k[key].previous ?? 0})`;
    const movedTotal = movedOut.reduce((sum, r) => sum + r.count, 0);
    // Reasons only once enough patients have left, and without counts: with
    // one or two, a reason would point to a person the admin could name.
    const reasons =
      movedTotal >= MIN_FOR_REASONS
        ? ` Most common reasons: ${movedOut.slice(0, 3).map((r) => TRANSFER_REASON_LABELS[r._id] ?? "Other").join("; ")}.`
        : "";

    return [
      `CLINIC STATS, ${stats.range.from} to ${stats.range.to}, compared with the ${stats.range.days} days before`,
      `Patients registered now: ${patients}. Doctors now: ${doctors}.`,
      `Bookings: ${both("bookings", false)}`,
      `Completion rate: ${both("completionRate")}. No-show rate: ${both("noShowRate")}. Cancellation rate: ${both("cancellationRate")}.`,
      `Slot use: ${both("slotUse")}`,
      `By status: ${stats.statusSplit.map((s) => `${s.status} ${s.count}`).join(", ")}`,
      `Today: ${stats.today.total} appointments (${stats.today.pending} waiting for confirmation, ${stats.today.confirmed} confirmed).`,
      `Waitlist: ${stats.waitlist.waiting} waiting now; ${stats.waitlist.refilled} freed slots refilled in this period.`,
      `Patients who joined from other clinics in this period: ${stats.transfers.in}. Moved to other clinics in this period: ${stats.transfers.out}.`,
      `Moved to other clinics, all time: ${movedTotal}.${reasons}`,
      "DOCTORS (bookings, no-show rate, slot use)",
      ...stats.doctors.map((d) => `- ${nameOf(d.name)}: ${d.bookings}, ${percent(d.noShowRate)}, ${percent(d.slotUse)}`),
    ].join("\n");
  },
});

/** Below this many moves out, Tunji gives no reasons at all. */
const MIN_FOR_REASONS = 5;

/** Unused codes are open doors into the clinic: Tunji never sees the code itself, only when it was made. */
const unusedCodes = (clinicId: string) => ({ clinicId, usedBy: null, expiresAt: { $gt: new Date() } });

export const getInviteCodes = defineTool({
  name: "get_invite_codes",
  description:
    "List the clinic's unused doctor invite codes (when each was made and when it expires), with refs like I2. " +
    "Call this when the admin asks about invite codes or wants to revoke one. New codes are made on the My clinic page.",
  roles: ADMIN,
  input: z.object({}),
  async run(_input, { user, refs }) {
    if (!user.clinicId) throw new ToolError("This admin has not set up a clinic yet.");
    await connectDB();
    const codes = await InviteCode.find(unusedCodes(user.clinicId))
      .sort({ createdAt: -1 })
      .limit(10)
      .select("createdAt expiresAt")
      .lean<{ _id: mongoose.Types.ObjectId; createdAt: Date; expiresAt: Date }[]>();
    if (!codes.length) return "UNUSED INVITE CODES: none.";
    return [
      `UNUSED INVITE CODES: ${codes.length}`,
      ...codes.map((c) => `${refs.add("invite", { id: c._id })} made ${shortDay(ymdOf(c.createdAt))}, expires ${shortDay(ymdOf(c.expiresAt))}`),
    ].join("\n");
  },
});

export const offerRevokeInvite = defineTool({
  name: "offer_revoke_invite",
  description: "Offer a Revoke button for one unused invite code (a ref like I2 from get_invite_codes). Call it once per code the admin wants to revoke.",
  roles: ADMIN,
  input: z.object({ invite: z.string().describe("The invite code ref, like I2") }),
  async run({ invite }, { user, refs }) {
    const id = refs.idOf(invite, "invite");
    if (!id || !user.clinicId) throw new ToolError("Unknown invite code ref. Call get_invite_codes first.");
    await connectDB();
    if (!(await InviteCode.exists({ _id: id, ...unusedCodes(user.clinicId) }))) {
      throw new ToolError("This code was already used, revoked or has expired.");
    }
    return buttonReady(refs.add("action", { action: "revoke_invite", id: new mongoose.Types.ObjectId(id) }));
  },
});

export const ADMIN_TOOLS = [getClinicStats, getInviteCodes, offerRevokeInvite];
