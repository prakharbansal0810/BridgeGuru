import "server-only";
// Instructor-booking domain: creating a recurring weekly enrollment,
// listing an instructor's/learner's occurrence calendar, and marking
// attendance. See the Milestone 2 comment block in prisma/schema.prisma for
// the "occurrences are computed, not stored" design decision this all rests on.
import { Prisma } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";
import { notifyInstructorBookingConfirmed } from "../notify/transactional";
import {
  recordPendingBookingPayment,
  refundPaymentForBooking,
  regionCurrency,
  startBookingCharge,
} from "../payments/paymentService";
import { todayISO } from "./dateUtils";
import {
  InstructorOccurrence,
  LearnerOccurrence,
  Occurrence,
  Slot,
  WEEKS_PER_MONTH,
  instructorOccurrences as computeInstructorOccurrences,
  learnerOccurrences as computeLearnerOccurrences,
  occurrencesForBooking,
} from "./occurrences";
import { canSubmitSessionFeedback, toSessionFeedbackView, type SessionFeedbackView } from "./sessionFeedback";

export interface CreateBookingInput {
  slotIndices: number[];
  termMonths: number;
  paymentMethod: string;
  autoRenew?: boolean;
  region: string;
  startDate?: string; // "YYYY-MM-DD"; defaults to today
  // The learner-entered/confirmed charge for this booking — simulated
  // today (see paymentService.ts), but the amount itself is real: whatever
  // the frontend showed as the rate × sessions, not server-recalculated
  // here, so what the learner saw is exactly what gets charged and recorded.
  amount: number;
}

/**
 * Book a learner into one or more of an instructor's recurring weekly
 * slots for a fixed number of months.
 *
 * Reads the instructor's current `slots` jsonb, checks every requested slot
 * still has a vacancy, then writes the incremented enrolled counts and the
 * new Booking row inside one transaction. This narrows but does not fully
 * close a race: two learners requesting the last opening in the same slot
 * at nearly the same instant could both read "1 vacancy" before either
 * writes back. Acceptable at this project's scale/traffic (matches the
 * jsonb-for-slots tradeoff already made in Milestone 1); if this ever needs
 * to be airtight, the fix is a `SELECT ... FOR UPDATE` on the profile row
 * (Prisma requires raw SQL for that) or moving slot capacity into its own
 * table with a real row lock.
 *
 * @throws HttpError 404 if the instructor has no verified profile.
 * @throws HttpError 400 if slotIndices is empty or references a slot that doesn't exist.
 * @throws HttpError 409 if any requested slot is already full.
 * @throws HttpError 402 if the gateway rejects the charge outright, or 502
 *   if it is unreachable — in both cases the reservation made above is
 *   released before the error propagates (see startBookingCharge).
 */
export async function createInstructorBooking(learnerId: string, instructorId: string, input: CreateBookingInput) {
  if (!input.slotIndices.length) throw new HttpError(400, "At least one slot must be selected");

  // Resolved before the transaction: it's a read that decides which
  // provider handles this charge, and there's no reason to do it while
  // holding row locks on the instructor's schedule.
  const currency = await regionCurrency(input.region);

  const { booking, paymentId } = await prisma.$transaction(async (tx) => {
    const profile = await tx.instructorProfile.findUnique({ where: { userId: instructorId } });
    if (!profile) throw new HttpError(404, "Instructor not found");

    const slots = profile.slots as unknown as Slot[];
    for (const idx of input.slotIndices) {
      const slot = slots[idx];
      if (!slot) throw new HttpError(400, `Slot ${idx} does not exist on this instructor's schedule`);
      if (slot.enrolled >= slot.cap) throw new HttpError(409, `Slot ${idx} (${slot.day}) is already full`);
    }

    // Every requested slot has room — commit the enrollment increments.
    const updatedSlots = slots.map((slot, idx) =>
      input.slotIndices.includes(idx) ? { ...slot, enrolled: slot.enrolled + 1 } : slot
    );
    await tx.instructorProfile.update({
      where: { userId: instructorId },
      data: { slots: updatedSlots as unknown as Prisma.InputJsonValue },
    });

    const firstSlot = slots[input.slotIndices[0] as number] as Slot;
    const booking = await tx.booking.create({
      data: {
        learnerId,
        instructorId,
        slotIndices: input.slotIndices,
        format: firstSlot.fmt ?? "group",
        perWeek: input.slotIndices.length,
        termMonths: input.termMonths,
        totalSessions: input.slotIndices.length * input.termMonths * WEEKS_PER_MONTH,
        paymentMethod: input.paymentMethod,
        autoRenew: input.autoRenew ?? false,
        region: input.region,
        startDate: new Date(input.startDate ?? todayISO()),
        // Holds capacity but is not yet a confirmed class — see ADR-003.
        // startBookingCharge flips it to active when a provider settles
        // synchronously; otherwise only the webhook does.
        status: "pending_payment",
      },
    });

    // The Payment row is recorded here, pending, inside the same
    // transaction that reserved the slot — so a seat is never held without
    // a payment row accounting for it. The GATEWAY call deliberately is
    // NOT here: it is a network round-trip, and holding a transaction open
    // across one exhausts the connection pool under load. See ADR-003.
    const payment = await recordPendingBookingPayment(tx, {
      payerId: learnerId,
      amount: input.amount,
      region: input.region,
      currency,
      purpose: "instructor_booking",
      bookingId: booking.id,
    });

    return { booking, paymentId: payment.id };
  });

  // Past this point the reservation is committed and carries its own
  // deadline, so every failure below is recoverable: startBookingCharge
  // releases the seat on a gateway error, and paymentReaper catches the
  // case where this process dies outright.
  const started = await startBookingCharge(paymentId, currency);

  if (started.payment.status === "completed") {
    // A synchronous provider (mock/out-of-scope currency) settled inline —
    // the booking is already active, so notify exactly as before.
    await notifyInstructorBookingConfirmed(learnerId, instructorId);
    return { booking, checkout: undefined };
  }

  // Real gateway: the booking is pending_payment and stays that way until
  // the webhook confirms. No confirmation notification is sent yet — telling
  // a learner their class is booked before the money arrives is the exact
  // mistake this whole change exists to stop.
  return { booking, checkout: started.checkout };
}

/**
 * An instructor's full occurrence calendar across all their active
 * bookings, each occurrence carrying its attendance mark if one exists yet.
 */
export async function getInstructorOccurrences(
  instructorId: string
): Promise<(Omit<InstructorOccurrence, "roster"> & {
  present: boolean | null;
  roster: (InstructorOccurrence["roster"][number] & { feedback: SessionFeedbackView | null })[];
})[]> {
  const profile = await prisma.instructorProfile.findUnique({ where: { userId: instructorId } });
  if (!profile) throw new HttpError(404, "Instructor not found");

  const bookings = await prisma.booking.findMany({
    where: { instructorId, status: "active" },
    include: { learner: { select: { displayName: true, learnerLevel: true } } },
  });

  const occurrences = computeInstructorOccurrences(
    bookings.map((b) => ({
      id: b.id,
      slotIndices: b.slotIndices,
      occurrenceWeeks: b.termMonths * WEEKS_PER_MONTH,
      startDate: b.startDate,
      learnerId: b.learnerId,
      learnerName: b.learner.displayName,
      learnerLevel: b.learner.learnerLevel,
    })),
    profile.slots as unknown as Slot[],
    profile.holidays as unknown as string[]
  );

  const bookingIds = bookings.map((b) => b.id);
  const [attendanceRows, feedbackRows] = bookingIds.length
    ? await Promise.all([
        prisma.attendance.findMany({ where: { bookingId: { in: bookingIds } } }),
        prisma.sessionFeedback.findMany({ where: { bookingId: { in: bookingIds } } }),
      ])
    : [[], []];
  const attendanceByKey = new Map(attendanceRows.map((a) => [`${a.bookingId}|${a.slotIndex}|${a.occurrenceDate}`, a.present]));
  const feedbackByKey = new Map(feedbackRows.map((row) => [
    `${row.bookingId}|${row.slotIndex}|${row.occurrenceDate}`,
    toSessionFeedbackView(row),
  ]));

  return occurrences.map((occ) => ({
    ...occ,
    roster: occ.roster.map((entry) => ({
      ...entry,
      feedback: feedbackByKey.get(`${entry.bookingId}|${occ.slotIndex}|${occ.date}`) ?? null,
    })),
    // Roster entries share (slotIndex, date) but each has its own bookingId,
    // so attendance is really per-roster-entry, not per-occurrence-row —
    // exposed here as the first roster entry's mark for a single-learner
    // (1:1) occurrence; group-class callers should read per-roster-entry
    // attendance via POST /api/instructors/me/attendance instead.
    present: occ.roster[0] ? attendanceByKey.get(`${occ.roster[0].bookingId}|${occ.slotIndex}|${occ.date}`) ?? null : null,
  }));
}

/** All of one learner's sessions across every instructor they've booked, most recent first. */
export async function getLearnerOccurrences(
  learnerId: string,
): Promise<(LearnerOccurrence & {
  attendance: boolean | null;
  feedback: SessionFeedbackView | null;
  feedbackEligible: boolean;
})[]> {
  const bookings = await prisma.booking.findMany({
    where: { learnerId, status: "active" },
    include: { instructor: { include: { user: { select: { displayName: true } } } } },
  });

  const occurrences = computeLearnerOccurrences(
    bookings.map((b) => ({
      id: b.id,
      slotIndices: b.slotIndices,
      occurrenceWeeks: b.termMonths * WEEKS_PER_MONTH,
      startDate: b.startDate,
      instructorId: b.instructorId,
      instructorName: b.instructor.user.displayName,
      slots: b.instructor.slots as unknown as Slot[],
      holidays: b.instructor.holidays as unknown as string[],
    }))
  );
  const bookingIds = bookings.map((booking) => booking.id);
  const [feedbackRows, attendanceRows] = bookingIds.length
    ? await Promise.all([
        prisma.sessionFeedback.findMany({ where: { bookingId: { in: bookingIds } } }),
        prisma.attendance.findMany({ where: { bookingId: { in: bookingIds } }, select: { bookingId: true, slotIndex: true, occurrenceDate: true, present: true } }),
      ])
    : [[], []];
  const feedbackByKey = new Map(feedbackRows.map((row) => [
    `${row.bookingId}|${row.slotIndex}|${row.occurrenceDate}`,
    toSessionFeedbackView(row),
  ]));
  const attendanceByKey = new Map(attendanceRows.map((row) => [
    `${row.bookingId}|${row.slotIndex}|${row.occurrenceDate}`,
    row.present,
  ]));
  return occurrences.map((occurrence) => ({
    ...occurrence,
    feedback: feedbackByKey.get(`${occurrence.bookingId}|${occurrence.slotIndex}|${occurrence.date}`) ?? null,
    attendance: attendanceByKey.get(`${occurrence.bookingId}|${occurrence.slotIndex}|${occurrence.date}`) ?? null,
    feedbackEligible: canSubmitSessionFeedback(
      occurrence.status,
      attendanceByKey.get(`${occurrence.bookingId}|${occurrence.slotIndex}|${occurrence.date}`) ?? null,
    ),
  }));
}

/**
 * Record whether a specific learner showed up to a specific class occurrence.
 *
 * @param instructorId - must be the instructor who owns the booking (checked here, not just at the route layer).
 * @param bookingId - which learner's enrollment this occurrence belongs to.
 * @param slotIndex - which weekly slot.
 * @param date - "YYYY-MM-DD"; must be today or in the past.
 * @throws HttpError 404 if the booking doesn't belong to this instructor, or the (slotIndex, date) pair isn't a real occurrence of it.
 * @throws HttpError 400 if `date` is in the future.
 */
export async function markAttendance(
  instructorId: string,
  bookingId: string,
  slotIndex: number,
  date: string,
  present: boolean
): Promise<void> {
  const booking = await prisma.booking.findUnique({ where: { id: bookingId } });
  if (!booking || booking.instructorId !== instructorId) throw new HttpError(404, "Booking not found");

  if (date > todayISO()) throw new HttpError(400, "Cannot mark attendance for a class that hasn't happened yet");

  const profile = await prisma.instructorProfile.findUniqueOrThrow({ where: { userId: instructorId } });
  const occurrences: Occurrence[] = occurrencesForBooking(
    { id: booking.id, slotIndices: booking.slotIndices, occurrenceWeeks: booking.termMonths * WEEKS_PER_MONTH, startDate: booking.startDate },
    profile.slots as unknown as Slot[],
    profile.holidays as unknown as string[]
  );
  const isRealOccurrence = occurrences.some((o) => o.slotIndex === slotIndex && o.date === date);
  if (!isRealOccurrence) throw new HttpError(404, "No class occurrence at that slot/date for this booking");

  await prisma.attendance.upsert({
    where: { bookingId_slotIndex_occurrenceDate: { bookingId, slotIndex, occurrenceDate: date } },
    create: { bookingId, slotIndex, occurrenceDate: date, present, markedById: instructorId },
    update: { present, markedById: instructorId, markedAt: new Date() },
  });
}

/** The attendance mark for one specific occurrence, or null if never marked. */
export async function getAttendance(bookingId: string, slotIndex: number, date: string): Promise<boolean | null> {
  const row = await prisma.attendance.findUnique({
    where: { bookingId_slotIndex_occurrenceDate: { bookingId, slotIndex, occurrenceDate: date } },
  });
  return row ? row.present : null;
}

/**
 * Self-service cancellation: a learner cancels their own booking. Frees
 * every slot vacancy the booking was holding (the mirror image of
 * createInstructorBooking's enrolled-count increments) and marks the
 * booking cancelled — future occurrence-calendar reads simply stop
 * including it (getInstructorOccurrences/getLearnerOccurrences only ever
 * query `status: "active"` bookings), no separate cleanup needed.
 *
 * No refund is issued — this project's payments are simulated (see
 * paymentService.ts's header comment); there is no real charge to reverse,
 * and a fake-refund Payment row would misrepresent the earnings ledger it
 * feeds. A real payment provider's refund call is the natural place to add
 * one later, at this exact point in the transaction.
 *
 * @throws HttpError 404 if the booking doesn't exist or isn't this learner's.
 * @throws HttpError 409 if the booking is already cancelled.
 */
export async function cancelInstructorBooking(learnerId: string, bookingId: string): Promise<void> {
  await prisma.$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id: bookingId } });
    if (!booking || booking.learnerId !== learnerId) throw new HttpError(404, "Booking not found");
    if (booking.status !== "active") throw new HttpError(409, "This booking is already cancelled");

    const profile = await tx.instructorProfile.findUnique({ where: { userId: booking.instructorId } });
    if (profile) {
      const slots = profile.slots as unknown as Slot[];
      const updatedSlots = slots.map((slot, idx) =>
        booking.slotIndices.includes(idx) ? { ...slot, enrolled: Math.max(0, slot.enrolled - 1) } : slot
      );
      await tx.instructorProfile.update({
        where: { userId: booking.instructorId },
        data: { slots: updatedSlots as unknown as Prisma.InputJsonValue },
      });
    }
    // profile can be null if the instructor's profile was somehow removed
    // after this booking was made — cancelling the booking itself should
    // still succeed rather than getting stuck behind a slot count that no
    // longer has anywhere to live.

    await tx.booking.update({ where: { id: bookingId }, data: { status: "cancelled" } });
    await refundPaymentForBooking(tx, { bookingId });
  });
}
