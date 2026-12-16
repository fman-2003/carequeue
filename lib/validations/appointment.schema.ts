import { z } from "zod";
import { APPOINTMENT_STATUSES } from "@/lib/constants";

/**
 * Ids are matched against the ObjectId format rather than accepted as any
 * non-empty string. That rejects the object-shaped payloads used for
 * NoSQL operator injection (`{"patientId": {"$ne": null}}`) at the edge,
 * before they can reach a query builder.
 */
const objectId = z.string().regex(/^[0-9a-fA-F]{24}$/, "Invalid id");

/** "09:00 - 09:30" — the shape generateSlots produces. */
const timeSlot = z
  .string()
  .trim()
  .regex(/^\d{2}:\d{2} - \d{2}:\d{2}$/, "Invalid time slot");

/**
 * The calendar day. Accepts "2026-12-03" or a full ISO string (what the
 * old booking form sent); only the day part is used.
 */
const day = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}(T[\d:.]+Z)?$/, "Invalid date")
  .transform((value) => value.slice(0, 10));

export const createAppointmentSchema = z.object({
  patientId: objectId,
  clinicId: objectId,
  // "any": a patient with no preferred doctor lets the app pick a free one.
  doctorId: z.union([objectId, z.literal("any")]),
  date: day,
  timeSlot,
  reason: z.string().trim().max(500).optional(),
});

/** Only the status changes. To move a booking: cancel it and book again. */
export const updateAppointmentSchema = z.object({
  status: z.enum(APPOINTMENT_STATUSES),
});

/**
 * GET /api/appointments query. Every value has a safe default and a cap,
 * so a request can never ask for "everything".
 */
export const listAppointmentsSchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(50).default(15),
  status: z.enum([...APPOINTMENT_STATUSES, "active"]).optional(),
  scope: z.enum(["today", "upcoming", "past"]).optional(),
  sort: z.enum(["newest", "oldest"]).optional(),
  q: z.string().trim().max(60).optional(),
  doctorId: objectId.optional(),
  from: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  to: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export type CreateAppointmentInput = z.infer<typeof createAppointmentSchema>;
export type UpdateAppointmentInput = z.infer<typeof updateAppointmentSchema>;
export type ListAppointmentsQuery = z.infer<typeof listAppointmentsSchema>;
