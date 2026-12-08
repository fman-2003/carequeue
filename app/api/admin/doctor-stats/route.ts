import { NextRequest, NextResponse } from "next/server";
import mongoose from "mongoose";
import {
  authenticate,
  requireRole,
  requireClinic,
  isValidObjectId,
  badRequest,
} from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import Appointment from "@/lib/models/Appointment";
import Waitlist from "@/lib/models/Waitlist";
import { handleServiceError } from "@/lib/security/errors";

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const roleError = requireRole(payload.role, ["admin"]);
  if (roleError) return roleError;

  const { clinicId, error: clinicError } = requireClinic(payload);
  if (clinicError) return clinicError;

  const { searchParams } = new URL(req.url);
  const doctorId = searchParams.get("doctorId");

  if (!isValidObjectId(doctorId)) {
    return badRequest("A valid doctorId is required");
  }

  try {
    await connectDB();

    // The doctor must belong to this admin's clinic — otherwise the
    // endpoint reports on any doctor on the platform by id.
    const doctorInClinic = await User.exists({
      _id: doctorId,
      role: "doctor",
      clinicId,
    });

    if (!doctorInClinic) {
      return NextResponse.json(
        { error: "Doctor not found at your clinic" },
        { status: 404 },
      );
    }

    const [byStatus, waitlistCount] = await Promise.all([
      // Counted in the database: five numbers back instead of every booking.
      Appointment.aggregate<{ _id: string; count: number }>([
        { $match: { doctorId: new mongoose.Types.ObjectId(doctorId), clinicId: new mongoose.Types.ObjectId(clinicId) } },
        { $group: { _id: "$status", count: { $sum: 1 } } },
      ]),

      // Scoped to the clinic as well; the count previously spanned every
      // clinic this doctor might appear in.
      Waitlist.countDocuments({
        doctorId,
        clinicId,
        status: { $in: ["waiting", "notified"] },
      }),
    ]);

    const count = (status: string) => byStatus.find((row) => row._id === status)?.count ?? 0;
    const total = byStatus.reduce((sum, row) => sum + row.count, 0);
    const completed = count("completed");
    const noShow = count("no-show");
    const cancelled = count("cancelled");
    const pending = count("pending");
    const closed = completed + noShow;

    return NextResponse.json({
      stats: {
        total,
        completed,
        noShow,
        cancelled,
        pending,
        waitlistCount,
        completionRate: closed > 0 ? Math.round((completed / closed) * 100) : 0,
        noShowRate: closed > 0 ? Math.round((noShow / closed) * 100) : 0,
      },
    });
  } catch (err) {
    return handleServiceError("admin/doctor-stats GET", err, 500);
  }
}
