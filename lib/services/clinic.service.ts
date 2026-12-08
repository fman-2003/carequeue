/* eslint-disable @typescript-eslint/no-explicit-any */
import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import Clinic from "@/lib/models/Clinic";
import User from "@/lib/models/User";
import { AppError } from "@/lib/security/errors";
import {
  CreateClinicInput,
  UpdateClinicInput,
} from "@/lib/validations/clinic.schema";

/**
 * An admin creates exactly one clinic, once.
 *
 * Step 1 claims the admin's empty clinicId in a single update that only
 * matches while it is still null. Two requests racing here: one matches,
 * the other matches nothing and is refused. The unique index on
 * clinics.adminId is a second guard. If creating the clinic then fails
 * (for example a duplicate email), the claim is undone.
 */
export async function createClinic(data: CreateClinicInput, adminId: string) {
  await connectDB();

  const clinicId = new mongoose.Types.ObjectId();
  const claim = await User.updateOne(
    { _id: adminId, role: "admin", clinicId: null },
    { $set: { clinicId } },
  );
  if (claim.modifiedCount === 0) {
    throw new AppError("Your account is already linked to a clinic", 403);
  }

  try {
    return await Clinic.create({ ...data, _id: clinicId, adminId });
  } catch (error: unknown) {
    await User.updateOne({ _id: adminId, clinicId }, { $set: { clinicId: null } });
    if ((error as { code?: number }).code === 11000) {
      throw new AppError("A clinic with this email already exists", 409);
    }
    throw error;
  }
}

export async function getClinic(id: string) {
  await connectDB();
  
  try {
    const clinic = await Clinic.findById(id).lean();
    if (!clinic) throw new Error("Clinic not found");
    return clinic;
  } catch (error: any) {
    throw new Error(error.message);
  }
}

export async function updateClinic(
  id: string,
  adminId: string,
  data: UpdateClinicInput,
) {
  await connectDB();
  
  try {
    // it is necessary to check if the clinic exists and belongs to the admin before updating
    // if not, an admin might be able to mutate another clinic's data
    const clinic = await Clinic.findOneAndUpdate(
      { _id: id, adminId },
      { $set: data },
      { returnDocument: "after" },
    );

    if (!clinic)
      throw new Error("Clinic not found or you do not have permission");
    return clinic;
  } catch (error: any) {
    throw new Error(error.message);
  }
}
