import mongoose from "mongoose";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import User from "@/lib/models/User";
import { getAnalytics, type AdminAnalytics } from "@/lib/services/analytics.service";
import { TRANSFER_REASON_LABELS, type TransferReason } from "@/lib/constants";
import { defineTool, range, ToolError } from "../tool";
import { nameOf, percent } from "../format";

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
      `Moved to other clinics, all time: ${movedTotal}${movedTotal ? ` (${movedOut.map((r) => `${TRANSFER_REASON_LABELS[r._id] ?? "Other"} ${r.count}`).join(", ")})` : ""}.`,
      "DOCTORS (bookings, no-show rate, slot use)",
      ...stats.doctors.map((d) => `- ${nameOf(d.name)}: ${d.bookings}, ${percent(d.noShowRate)}, ${percent(d.slotUse)}`),
    ].join("\n");
  },
});

export const ADMIN_TOOLS = [getClinicStats];
