import { NextRequest, NextResponse } from "next/server";
import { authenticate, assertSameOrigin } from "@/lib/auth/middleware";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";
import { forgetChats } from "@/lib/models/ChatSession";
import { z } from "zod";
import { signToken } from "@/lib/auth/jwt";
import { setSessionCookie } from "@/lib/auth/session";
import { validateAvatar } from "@/lib/security/fileValidation";
import { uploadAvatar } from "@/lib/services/storage.service";
import { enforceRateLimit, RATE_LIMITS } from "@/lib/security/rateLimit";
import { handleServiceError, readJson } from "@/lib/security/errors";
import { LANGUAGES, NG_PHONE } from "@/lib/constants";
import { toE164 } from "@/lib/utils/phone";
import { isPhoneTaken } from "@/lib/services/auth.service";

const updateProfileSchema = z
  .object({
    name: z
      .string()
      .trim()
      .min(2, "Name must be at least 2 characters")
      .max(100)
      .optional(),
    email: z.email("Invalid email").max(254).toLowerCase().trim().optional(),
    // Was an unvalidated free-text field, which meant anything could be
    // written to the column the WhatsApp webhook uses to identify a user.
    phone: z
      .string()
      .trim()
      .regex(NG_PHONE, "Invalid phone number (Use nigerian format)")
      // Saved as "+234...", the form WhatsApp and the webhook use.
      .transform(toE164)
      .optional(),
    preferredLanguage: z.enum(LANGUAGES).optional(),
    /** Patients only: let Tunji read their health records (stored as the time they agreed). */
    aiConsent: z.boolean().optional(),
  })
  .refine((data) => Object.keys(data).length > 0, {
    message: "No fields to update",
  });

export async function GET(req: NextRequest) {
  const { payload, error } = await authenticate(req);
  if (error) return error;

  try {
    await connectDB();

    const user = await User.findById(payload.userId)
      .select("-password")
      .populate("preferredDoctorId", "name email")
      .populate("clinicId", "name")
      .lean();

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    return NextResponse.json({ user });
  } catch (err) {
    return handleServiceError("users/profile GET", err, 500);
  }
}

export async function PATCH(req: NextRequest) {
  const originError = assertSameOrigin(req);
  if (originError) return originError;

  const { payload, error } = await authenticate(req);
  if (error) return error;

  try {
    const contentType = req.headers.get("content-type") || "";

    if (contentType.includes("multipart/form-data")) {
      const limited = enforceRateLimit(
        req,
        "avatar-upload",
        RATE_LIMITS.upload,
        payload.userId,
      );
      if (limited) return limited;

      /**
       * The declared MIME type was the only check before. It comes from
       * the browser, so an attacker could label any payload `image/png`.
       * validateAvatar re-reads the file signature and rejects anything
       * whose bytes disagree.
       */
      const file = await validateAvatar(
        (await req.formData()).get("profilePicture"),
      );

      const stored = await uploadAvatar(file.buffer, {
        userId: payload.userId,
        kind: file.kind,
      });

      await connectDB();
      const user = await User.findByIdAndUpdate(
        payload.userId,
        { profilePicture: stored.url },
        { returnDocument: "after" },
      ).select("-password");

      return NextResponse.json({ user });
    }

    // JSON update — name, email, phone, language, AI consent
    const body = await readJson(req);
    const parsed = updateProfileSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.flatten().fieldErrors },
        { status: 400 },
      );
    }

    await connectDB();

    /**
     * Only these fields reach the update. The schema strips everything
     * else, so role, clinicId, isVerified, and password stay out of reach
     * of a profile edit.
     */
    const update: Record<string, string | Date | null> = {};
    if (parsed.data.name) update.name = parsed.data.name;
    if (parsed.data.email) update.email = parsed.data.email;
    if (parsed.data.phone) update.phone = parsed.data.phone;
    if (parsed.data.preferredLanguage) update.preferredLanguage = parsed.data.preferredLanguage;
    if (parsed.data.aiConsent !== undefined) {
      // The consent is the patient's own: staff records are never read by Tunji.
      if (payload.role !== "patient") {
        return NextResponse.json({ error: "Only patients can change this setting" }, { status: 403 });
      }
      update.aiConsentAt = parsed.data.aiConsent ? new Date() : null;
    }

    if (parsed.data.phone && (await isPhoneTaken(parsed.data.phone, payload.userId))) {
      return NextResponse.json({ error: "That email or phone number is already in use" }, { status: 409 });
    }

    const user = await User.findByIdAndUpdate(
      payload.userId,
      { $set: update },
      { returnDocument: "after", runValidators: true },
    ).select("-password");

    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    // Consent withdrawn: the chat may hold summaries of the record, so it is forgotten now.
    if (parsed.data.aiConsent === false) await forgetChats(payload.userId);

    // The email is a token claim, so changing it re-issues the session
    // cookie rather than handing a token back to client script.
    if (parsed.data.email && parsed.data.email !== payload.email) {
      const token = signToken({
        userId: payload.userId,
        email: parsed.data.email,
        role: payload.role,
        clinicId: payload.clinicId,
        sv: payload.sv,
      });

      return setSessionCookie(NextResponse.json({ user }), token);
    }

    return NextResponse.json({ user });
  } catch (err) {
    // A duplicate email or phone surfaces as a driver error; report it as
    // a conflict instead of leaking the index name.
    if (
      typeof err === "object" &&
      err !== null &&
      (err as { code?: number }).code === 11000
    ) {
      return NextResponse.json(
        { error: "That email or phone number is already in use" },
        { status: 409 },
      );
    }
    return handleServiceError("users/profile PATCH", err, 500);
  }
}
