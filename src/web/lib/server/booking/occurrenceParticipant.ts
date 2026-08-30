import "server-only";
import { HttpError } from "../http";
import { prisma } from "../db";
import { Slot, WEEKS_PER_MONTH, occurrencesForBooking } from "./occurrences";

export interface OccurrenceParticipant {
  isInstructor: boolean;
  instructorName: string;
  slot: Slot;
  /** Every active booking whose recurrence lands on this exact (slotIndex, date). */
  bookingsHere: Array<{ id: string; learnerId: string }>;
}

/**
 * The shared access-control boundary for one computed class occurrence: the
 * caller must be the instructor who owns it or a learner with an active
 * booking covering this exact (slotIndex, date). Used by video join and by
 * class notes. Same 404/403 discipline as resolveJoinAccess — "no such
 * class" and "not your class" are only distinguished after the occurrence
 * is confirmed real.
 */
export async function resolveOccurrenceParticipant(
  callerId: string,
  instructorId: string,
  slotIndex: number,
  date: string,
): Promise<OccurrenceParticipant> {
  const profile = await prisma.instructorProfile.findUnique({
    where: { userId: instructorId },
    include: { user: { select: { displayName: true } } },
  });
  if (!profile) throw new HttpError(404, "This class no longer exists");

  const slots = profile.slots as unknown as Slot[];
  const slot = slots[slotIndex];
  if (!slot) throw new HttpError(404, "This class no longer exists");

  const bookings = await prisma.booking.findMany({ where: { instructorId, status: "active" } });
  const bookingsHere = bookings
    .filter((b) =>
      occurrencesForBooking(
        { id: b.id, slotIndices: b.slotIndices, occurrenceWeeks: b.termMonths * WEEKS_PER_MONTH, startDate: b.startDate },
        slots,
      ).some((occ) => occ.slotIndex === slotIndex && occ.date === date),
    )
    .map((b) => ({ id: b.id, learnerId: b.learnerId }));

  if (!bookingsHere.length) throw new HttpError(404, "This class no longer exists");

  const isInstructor = callerId === instructorId;
  const callerIsLearnerHere = bookingsHere.some((b) => b.learnerId === callerId);
  if (!isInstructor && !callerIsLearnerHere) throw new HttpError(403, "You're not part of this class");

  return { isInstructor, instructorName: profile.user.displayName, slot, bookingsHere };
}
