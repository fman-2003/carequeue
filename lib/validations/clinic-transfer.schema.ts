import { z } from "zod";
import { TRANSFER_REASONS } from "@/lib/constants";

export const clinicTransferSchema = z
  .object({
    toClinicId: z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid clinic id"),
    reason: z.enum(TRANSFER_REASONS, { message: "Please choose a reason" }),
    note: z.string().trim().max(300, "Keep the note under 300 characters").optional(),
    // The patient must tick the box: their records will be shared.
    consent: z.literal(true, { message: "Please agree to share your records with the new clinic" }),
    password: z.string().min(1, "Enter your password").max(72),
  })
  .refine((data) => data.reason !== "other" || (data.note?.length ?? 0) >= 10, {
    message: "Please tell us your reason in at least 10 characters",
    path: ["note"],
  });

export type ClinicTransferInput = z.infer<typeof clinicTransferSchema>;
