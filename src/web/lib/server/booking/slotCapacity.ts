import "server-only";
/**
 * Releasing held slot capacity, in one place.
 *
 * Three different things now give a seat back — a learner cancelling, the
 * reaper timing out an abandoned checkout, and a gateway-reported payment
 * failure — and every one of them has to decrement exactly the same
 * counters. Duplicating that arithmetic is how capacity drifts: one path
 * forgets the Math.max(0, ...) floor, or misses host bookings, and the
 * schedule slowly fills up with seats nobody occupies.
 *
 * Lives under booking/ rather than payments/ because it is booking-domain
 * arithmetic, and — importantly — it imports nothing from payments/, so
 * paymentService and paymentReaper can both use it without a cycle.
 */
import { Prisma } from "@prisma/client";

import type { Slot } from "./occurrences";

/** Gives back the seats one instructor booking is holding. Safe to call when the profile is gone. */
export async function releaseInstructorSlots(
  tx: Prisma.TransactionClient,
  booking: { instructorId: string; slotIndices: number[] }
): Promise<void> {
  const profile = await tx.instructorProfile.findUnique({ where: { userId: booking.instructorId } });
  // A profile removed after the booking was made shouldn't wedge the
  // release — same tolerance cancelInstructorBooking has always had.
  if (!profile) return;

  const slots = profile.slots as unknown as Slot[];
  const updated = slots.map((slot, idx) =>
    booking.slotIndices.includes(idx) ? { ...slot, enrolled: Math.max(0, slot.enrolled - 1) } : slot
  );
  await tx.instructorProfile.update({
    where: { userId: booking.instructorId },
    data: { slots: updated as unknown as Prisma.InputJsonValue },
  });
}

/** The host-side equivalent — a host booking holds exactly one slot. */
export async function releaseHostSlot(
  tx: Prisma.TransactionClient,
  hostBooking: { hostId: string; slotIndex: number }
): Promise<void> {
  const profile = await tx.hostProfile.findUnique({ where: { userId: hostBooking.hostId } });
  if (!profile) return;

  const slots = profile.slots as unknown as Slot[];
  const updated = slots.map((slot, idx) =>
    idx === hostBooking.slotIndex ? { ...slot, enrolled: Math.max(0, slot.enrolled - 1) } : slot
  );
  await tx.hostProfile.update({
    where: { userId: hostBooking.hostId },
    data: { slots: updated as unknown as Prisma.InputJsonValue },
  });
}

/**
 * Releases whichever reservation a payment is holding and moves the
 * booking to `status`.
 *
 * Only ever acts on a booking still in `pending_payment`: once a booking
 * is active (or already expired/cancelled) its capacity is either
 * legitimately held or already returned, and decrementing again would
 * silently over-free a seat. That guard is what makes this safe to call
 * from a retried webhook or an overlapping reaper run.
 */
export async function releaseReservation(
  tx: Prisma.TransactionClient,
  payment: { bookingId: string | null; hostBookingId: string | null },
  status: "expired" | "cancelled"
): Promise<void> {
  if (payment.bookingId) {
    const booking = await tx.booking.findUnique({ where: { id: payment.bookingId } });
    if (!booking || booking.status !== "pending_payment") return;
    await releaseInstructorSlots(tx, booking);
    await tx.booking.update({ where: { id: booking.id }, data: { status } });
    return;
  }
  if (payment.hostBookingId) {
    const hostBooking = await tx.hostBooking.findUnique({ where: { id: payment.hostBookingId } });
    if (!hostBooking || hostBooking.status !== "pending_payment") return;
    await releaseHostSlot(tx, hostBooking);
    await tx.hostBooking.update({ where: { id: hostBooking.id }, data: { status } });
  }
  // Neither set → a registration fee, which holds no capacity. Nothing to do.
}
