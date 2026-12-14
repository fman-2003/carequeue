import { NextRequest, NextResponse } from "next/server";
import {
  authenticate,
  requireClinic,
  isValidObjectId,
  badRequest,
  forbidden,
} from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { getClinic } from "@/lib/services/clinic.service";
import {
  getAvailableSlots,
  getDaySummary,
  isWorkingDay,
  type ClinicHours,
  type DoctorSchedule,
} from "@/lib/utils/generateSlots";
import { handleServiceError } from "@/lib/security/errors";

type Params = { params: Promise<{ id: string }> };

/**
 * GET /api/clinics/:id/slots?doctorId=<id or "any">&date=YYYY-MM-DD
 * GET /api/clinics/:id/slots?doctorId=<id or "any">&from=YYYY-MM-DD&days=14
 * A doctor's free times, inside their own days and hours. "any" merges
 * every doctor at the clinic: a time is free when one of them is.
 */
export async function GET(req: NextRequest, { params }: Params) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  const { id } = await params;
  if (!isValidObjectId(id)) return badRequest("Invalid clinic id");

  const { clinicId, error: clinicError } = requireClinic(payload);
  if (clinicError) return clinicError;

  // A caller may only read the calendar of the clinic they belong to.
  // Previously any clinic id worked, exposing every clinic's doctor
  // schedule and booked-slot pattern.
  if (id !== clinicId) {
    return forbidden("You can only view availability for your own clinic");
  }

  const { searchParams } = new URL(req.url);
  const doctorId = searchParams.get("doctorId");
  const date = searchParams.get("date");
  const anyDoctor = doctorId === "any";

  if (!anyDoctor && !isValidObjectId(doctorId)) {
    return badRequest("A valid doctorId is required");
  }

  // Two modes. ?date=YYYY-MM-DD lists that day's slots. ?from=YYYY-MM-DD&days=14
  // counts the free slots on each day, for the booking calendar.
  // The format check also guards the date parsing further down.
  const YMD = /^\d{4}-\d{2}-\d{2}$/;
  const from = searchParams.get("from");
  const days = Number(searchParams.get("days") ?? 14);
  if (from !== null) {
    if (!YMD.test(from)) return badRequest("from must be in YYYY-MM-DD format");
    if (!Number.isInteger(days) || days < 1 || days > 31) return badRequest("days must be a whole number from 1 to 31");
  } else if (!date || !YMD.test(date)) {
    return badRequest("date is required in YYYY-MM-DD format");
  }

  try {
    await connectDB();

    const [found, clinic] = await Promise.all([
      User.find({ role: "doctor", clinicId, ...(anyDoctor ? {} : { _id: doctorId }) })
        .select("_id schedule")
        .lean<{ _id: unknown; schedule?: DoctorSchedule | null }[]>(),
      getClinic(id) as Promise<ClinicHours>,
    ]);

    if (!found.length) {
      return NextResponse.json(
        { error: anyDoctor ? "This clinic has no doctors yet" : "Doctor not found at this clinic" },
        { status: 404 },
      );
    }
    const doctors = found.map((d) => ({ id: String(d._id), schedule: d.schedule ?? null }));

    if (from !== null) {
      return NextResponse.json(await getDaySummary({ clinic, doctors, from, days }));
    }

    if (!date || !isWorkingDay(date, clinic.workingDays)) {
      return badRequest("The clinic does not operate on this day");
    }

    const slots = await getAvailableSlots({ clinic, doctors, date });

    return NextResponse.json({ slots });
  } catch (err) {
    return handleServiceError("clinics/[id]/slots GET", err, 500);
  }
}
