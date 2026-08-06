// Host-booking domain: a seeker booking a single recurring slot with a
// partner-finding host. Mirrors shared/data.js's HOST_BOOKINGS. Simpler than
// instructorBookingService.ts in one respect (a single slotIndex, not an
// array — matches the prototype's HOST_BOOKINGS shape exactly) but follows
// the identical capacity-check-then-write transaction pattern; see
// bookingService.ts's createInstructorBooking for the full reasoning
// (including the documented small race window) — not repeated here.
import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../middleware/errorHandler";
import { chargeForBooking } from "../payments/paymentService";
import { todayISO } from "./dateUtils";
import { Slot, instructorOccurrences as computeGroupedOccurrences, occurrencesForBooking } from "./occurrences";

export interface CreateHostBookingInput {
  slotIndex: number;
  totalSessions: number;
  paymentMethod: string;
  region: string;
  startDate?: string;
  // See CreateBookingInput.amount in bookingService.ts for the same
  // "trusted from the client, simulated for now" reasoning.
  amount: number;
}

/**
 * Book a seeker into a host's single recurring slot.
 * @throws HttpError 404 if the host has no verified profile.
 * @throws HttpError 400 if slotIndex doesn't exist on the host's schedule.
 * @throws HttpError 409 if the slot is already full.
 * @throws HttpError 402 if the (simulated) payment fails.
 */
export async function createHostBooking(seekerId: string, hostId: string, input: CreateHostBookingInput) {
  return prisma.$transaction(async (tx) => {
    const profile = await tx.hostProfile.findUnique({ where: { userId: hostId } });
    if (!profile) throw new HttpError(404, "Host not found");

    const slots = profile.slots as unknown as Slot[];
    const slot = slots[input.slotIndex];
    if (!slot) throw new HttpError(400, `Slot ${input.slotIndex} does not exist on this host's schedule`);
    if (slot.enrolled >= slot.cap) throw new HttpError(409, `Slot ${input.slotIndex} (${slot.day}) is already full`);

    const updatedSlots = slots.map((s, idx) => (idx === input.slotIndex ? { ...s, enrolled: s.enrolled + 1 } : s));
    await tx.hostProfile.update({
      where: { userId: hostId },
      data: { slots: updatedSlots as unknown as Prisma.InputJsonValue },
    });

    const booking = await tx.hostBooking.create({
      data: {
        seekerId,
        hostId,
        slotIndex: input.slotIndex,
        totalSessions: input.totalSessions,
        paymentMethod: input.paymentMethod,
        region: input.region,
        startDate: new Date(input.startDate ?? todayISO()),
      },
    });

    await chargeForBooking(tx, {
      payerId: seekerId,
      amount: input.amount,
      region: input.region,
      purpose: "host_booking",
      hostBookingId: booking.id,
    });

    return booking;
  });
}

/**
 * A host's occurrence calendar, grouped exactly like an instructor's (see
 * bookingService.ts's getInstructorOccurrences) — reuses the same grouping
 * function since a HostBooking's single slotIndex is just the degenerate
 * (length-1) case of an instructor Booking's slotIndices array.
 */
export async function getHostOccurrences(hostId: string) {
  const profile = await prisma.hostProfile.findUnique({ where: { userId: hostId } });
  if (!profile) throw new HttpError(404, "Host not found");

  const bookings = await prisma.hostBooking.findMany({
    where: { hostId, status: "active" },
    include: { seeker: { select: { displayName: true } } },
  });

  // A host booking has no separate termMonths field — totalSessions IS the
  // week count directly (one session per week, one slot), so it passes
  // straight through as occurrenceWeeks with no month/week conversion.
  return computeGroupedOccurrences(
    bookings.map((b) => ({
      id: b.id,
      slotIndices: [b.slotIndex],
      occurrenceWeeks: b.totalSessions,
      startDate: b.startDate,
      learnerId: b.seekerId,
      learnerName: b.seeker.displayName,
    })),
    profile.slots as unknown as Slot[]
  );
}

/**
 * One seeker's own host bookings, most recently booked first — the seeker-
 * side equivalent of getLearnerOccurrences in bookingService.ts, but
 * summary-level (one row per booking) rather than occurrence-expanded:
 * a seeker booking is always a single weekly slot, so "which host, which
 * day/time, how many sessions left" is already the whole picture without
 * needing a full dated calendar the way a multi-slot instructor booking does.
 */
export async function getSeekerHostBookings(seekerId: string) {
  const bookings = await prisma.hostBooking.findMany({
    where: { seekerId, status: "active" },
    include: { host: { include: { user: { select: { displayName: true } } } } },
    orderBy: { createdAt: "desc" },
  });

  return bookings.map((b) => {
    const slots = b.host.slots as unknown as Slot[];
    const slot = slots[b.slotIndex];
    return {
      bookingId: b.id,
      hostId: b.hostId,
      hostName: b.host.user.displayName,
      day: slot?.day ?? null,
      start: slot?.start ?? null,
      end: slot?.end ?? null,
      totalSessions: b.totalSessions,
      startDate: b.startDate,
      region: b.region,
    };
  });
}

// Re-exported for callers that want the raw per-booking occurrence list
// (e.g. a future dated calendar for the seeker side) rather than the
// instructor-grouped roster shape.
export { occurrencesForBooking };
