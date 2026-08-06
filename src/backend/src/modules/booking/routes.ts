// HTTP layer for Milestone 2: instructor/host bookings, occurrence
// calendars, and attendance marking. Mirrors the shape of
// marketplace/routes.ts — Zod validation here, no business logic; all of
// that lives in bookingService.ts/hostBookingService.ts.
import { Router } from "express";
import { z } from "zod";
import { asyncHandler, HttpError, requireParam } from "../../middleware/errorHandler";
import { requireAuth } from "../../middleware/session";
import {
  createInstructorBooking,
  getInstructorOccurrences,
  getLearnerOccurrences,
  markAttendance,
} from "./bookingService";
import { createHostBooking, getHostOccurrences, getSeekerHostBookings } from "./hostBookingService";

export const bookingRouter = Router();

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

const createInstructorBookingSchema = z.object({
  slotIndices: z.array(z.number().int().nonnegative()).min(1, "At least one slot must be selected"),
  termMonths: z.number().int().positive(),
  paymentMethod: z.string().min(1),
  autoRenew: z.boolean().default(false),
  region: z.string().min(1),
  startDate: z.string().regex(ISO_DATE).optional(),
  // The amount shown/edited on the booking form (see instructor-profile.html)
  // — simulated payment for now, see paymentService.ts.
  amount: z.number().positive(),
});

// POST /instructors/:userId/bookings — a signed-in learner books one or
// more of the instructor's weekly slots for a fixed term. Any signed-in
// user may call this (not role-gated to "learner") since a guardian acting
// for a child, or a seeker also taking lessons, are both legitimate — the
// only real constraint (does this instructor have room) is enforced in
// bookingService.ts, not here.
bookingRouter.post(
  "/instructors/:userId/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const input = createInstructorBookingSchema.parse(req.body);
    const booking = await createInstructorBooking(req.user.id, requireParam(req, "userId"), input);
    res.status(201).json({ booking });
  })
);

// GET /instructors/me/occurrences — the signed-in instructor's full class
// roster (every active booking's dated occurrences, grouped by slot+date).
bookingRouter.get(
  "/instructors/me/occurrences",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const occurrences = await getInstructorOccurrences(req.user.id);
    res.json({ occurrences });
  })
);

// GET /learners/me/sessions — the signed-in learner's own session calendar
// across every instructor they've booked.
bookingRouter.get(
  "/learners/me/sessions",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const sessions = await getLearnerOccurrences(req.user.id);
    res.json({ sessions });
  })
);

const markAttendanceSchema = z.object({
  bookingId: z.string().min(1),
  slotIndex: z.number().int().nonnegative(),
  date: z.string().regex(ISO_DATE),
  present: z.boolean(),
});

// POST /instructors/me/attendance — the signed-in instructor marks a
// learner present/absent for one class occurrence. bookingService.ts
// re-checks that the booking actually belongs to this instructor and that
// (slotIndex, date) is a real occurrence — this route only validates shape.
bookingRouter.post(
  "/instructors/me/attendance",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const input = markAttendanceSchema.parse(req.body);
    await markAttendance(req.user.id, input.bookingId, input.slotIndex, input.date, input.present);
    res.status(204).send();
  })
);

const createHostBookingSchema = z.object({
  slotIndex: z.number().int().nonnegative(),
  totalSessions: z.number().int().positive(),
  paymentMethod: z.string().min(1),
  region: z.string().min(1),
  startDate: z.string().regex(ISO_DATE).optional(),
  amount: z.number().positive(),
});

// POST /hosts/:userId/bookings — a signed-in seeker books a host's single
// recurring slot. Same non-role-gated reasoning as the instructor route above.
bookingRouter.post(
  "/hosts/:userId/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const input = createHostBookingSchema.parse(req.body);
    const booking = await createHostBooking(req.user.id, requireParam(req, "userId"), input);
    res.status(201).json({ booking });
  })
);

// GET /hosts/me/occurrences — the signed-in host's occurrence roster.
bookingRouter.get(
  "/hosts/me/occurrences",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const occurrences = await getHostOccurrences(req.user.id);
    res.json({ occurrences });
  })
);

// GET /seekers/me/bookings — the signed-in seeker's own host bookings.
bookingRouter.get(
  "/seekers/me/bookings",
  requireAuth,
  asyncHandler(async (req, res) => {
    if (!req.user) throw new HttpError(401, "Not signed in");
    const bookings = await getSeekerHostBookings(req.user.id);
    res.json({ bookings });
  })
);
