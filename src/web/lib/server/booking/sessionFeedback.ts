import "server-only";
import type {
  RenewalIntent,
  SessionConfidenceChange,
  SessionPace,
} from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import type { OccurrenceStatus, Slot } from "./occurrences";
import { occurrencesForBooking, WEEKS_PER_MONTH } from "./occurrences";

export interface SessionFeedbackInput {
  rating: number;
  confidenceChange: SessionConfidenceChange;
  pace: SessionPace;
  renewalIntent: RenewalIntent;
  note: string;
}

export interface SessionFeedbackView extends SessionFeedbackInput {
  id: string;
  submittedAt: string;
  updatedAt: string;
}

export function canSubmitSessionFeedback(
  status: OccurrenceStatus,
  attendance: boolean | null,
): boolean {
  if (attendance === false) return false;
  return status === "completed" || (status === "today" && attendance === true);
}

export function toSessionFeedbackView(row: {
  id: string;
  rating: number;
  confidenceChange: SessionConfidenceChange;
  pace: SessionPace;
  renewalIntent: RenewalIntent;
  note: string;
  submittedAt: Date;
  updatedAt: Date;
}): SessionFeedbackView {
  return {
    id: row.id,
    rating: row.rating,
    confidenceChange: row.confidenceChange,
    pace: row.pace,
    renewalIntent: row.renewalIntent,
    note: row.note,
    submittedAt: row.submittedAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

/**
 * Create or revise the learner's feedback for one genuine class occurrence.
 * Ownership, occurrence validity, and post-session timing are rechecked here
 * so a crafted request cannot review another learner or an invented class.
 */
export async function submitSessionFeedback(
  learnerId: string,
  bookingId: string,
  slotIndex: number,
  occurrenceDate: string,
  input: SessionFeedbackInput,
): Promise<SessionFeedbackView> {
  const booking = await prisma.booking.findFirst({
    where: { id: bookingId, learnerId },
    include: { instructor: true },
  });
  if (!booking) throw new HttpError(404, "Booking not found");

  const occurrence = occurrencesForBooking(
    {
      id: booking.id,
      slotIndices: booking.slotIndices,
      occurrenceWeeks: booking.termMonths * WEEKS_PER_MONTH,
      startDate: booking.startDate,
    },
    booking.instructor.slots as unknown as Slot[],
    booking.instructor.holidays as unknown as string[],
  ).find((item) => item.slotIndex === slotIndex && item.date === occurrenceDate);
  if (!occurrence) throw new HttpError(404, "Class occurrence not found");

  const attendance = await prisma.attendance.findUnique({
    where: { bookingId_slotIndex_occurrenceDate: { bookingId, slotIndex, occurrenceDate } },
    select: { present: true },
  });
  if (!canSubmitSessionFeedback(occurrence.status, attendance?.present ?? null)) {
    if (attendance?.present === false) {
      throw new HttpError(400, "Feedback is unavailable for a session marked absent");
    }
    throw new HttpError(400, "Feedback opens after the class has finished");
  }

  const row = await prisma.sessionFeedback.upsert({
    where: { bookingId_slotIndex_occurrenceDate: { bookingId, slotIndex, occurrenceDate } },
    create: { bookingId, slotIndex, occurrenceDate, ...input },
    update: input,
  });
  return toSessionFeedbackView(row);
}
