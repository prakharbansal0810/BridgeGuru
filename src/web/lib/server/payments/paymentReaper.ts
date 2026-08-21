import "server-only";
/**
 * Timing out abandoned checkouts.
 *
 * ADR-003's reserve-then-confirm flow trades one problem for another: a
 * payer who opens Checkout and walks away leaves a seat held by a payment
 * that will never arrive. Without this sweep those seats accumulate and an
 * instructor's schedule silently fills with nobody.
 *
 * This is also the safety net for every crash-shaped failure in the flow —
 * a process that dies between reserving the slot and creating the order
 * leaves exactly the same pending row, and gets cleaned up by exactly the
 * same sweep. That is why the reservation carries its own deadline rather
 * than relying on the request handler to tidy up after itself.
 */
import { prisma } from "../db";
import { logger } from "../logger";
import { releaseReservation } from "../booking/slotCapacity";

/**
 * Fails every pending payment past its deadline and releases what it held.
 *
 * Each payment is settled in its own transaction: one row that cannot be
 * released (a booking deleted underneath it, say) must not roll back the
 * rest of the sweep. Returns how many were reaped, for logging and tests.
 *
 * @param now injectable so tests can advance time without waiting.
 */
export async function expirePendingPayments(now: Date = new Date()): Promise<number> {
  const stale = await prisma.payment.findMany({
    where: { status: "pending", expiresAt: { not: null, lte: now } },
    select: { id: true },
  });

  let reaped = 0;
  for (const { id } of stale) {
    try {
      await prisma.$transaction(async (tx) => {
        // Re-checked inside the transaction: a capture webhook may have
        // landed between the query above and this update, and confirming a
        // payment must always beat expiring it. updateMany's count is the
        // race check — zero means someone else settled it first.
        const updated = await tx.payment.updateMany({
          where: { id, status: "pending" },
          data: { status: "failed", failureReason: "expired", expiresAt: null },
        });
        if (updated.count === 0) return;

        const payment = await tx.payment.findUniqueOrThrow({ where: { id } });
        await releaseReservation(tx, payment, "expired");
        reaped += 1;
      });
    } catch (err) {
      // One bad row shouldn't stop the sweep — log it and keep going.
      logger.error({ err, paymentId: id }, "Failed to expire pending payment");
    }
  }

  if (reaped > 0) logger.info({ reaped }, "Expired abandoned checkouts");
  return reaped;
}
