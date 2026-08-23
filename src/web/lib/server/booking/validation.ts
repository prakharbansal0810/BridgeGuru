import "server-only";
import { z } from "zod";

// Ported from src/backend/src/modules/booking/routes.ts.
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

export const createInstructorBookingSchema = z.object({
  slotIndices: z.array(z.number().int().nonnegative()).min(1, "At least one slot must be selected"),
  termMonths: z.number().int().positive(),
  paymentMethod: z.string().min(1),
  autoRenew: z.boolean().default(false),
  region: z.string().min(1),
  startDate: z.string().regex(ISO_DATE).optional(),
  amount: z.number().positive(),
});

export const markAttendanceSchema = z.object({
  bookingId: z.string().min(1),
  slotIndex: z.number().int().nonnegative(),
  date: z.string().regex(ISO_DATE),
  present: z.boolean(),
});

export const sessionFeedbackSchema = z.object({
  rating: z.number().int().min(1).max(5),
  confidenceChange: z.enum(["lower", "unchanged", "higher"]),
  pace: z.enum(["too_slow", "about_right", "too_fast"]),
  renewalIntent: z.enum(["likely", "maybe", "unlikely", "not_ready"]),
  note: z.string().trim().max(1000).default(""),
});

export const createHostBookingSchema = z.object({
  slotIndex: z.number().int().nonnegative(),
  totalSessions: z.number().int().positive(),
  paymentMethod: z.string().min(1),
  region: z.string().min(1),
  startDate: z.string().regex(ISO_DATE).optional(),
  amount: z.number().positive(),
});
