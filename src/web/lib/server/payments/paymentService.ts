import "server-only";
// Payment recording + earnings aggregation. See paymentProvider.ts's header
// comment for the "simulated for now" decision — everything here is the
// real, permanent shape (schema, commission math, earnings ledger); only
// the actual charge() call underneath is a stand-in.
import { Prisma, PaymentPurpose } from "@prisma/client";
import { HttpError } from "../http";
import { logger } from "../logger";
import { prisma } from "../db";
import { currentProviderName, getPaymentProvider } from "./paymentProvider";

// BridgeGuru's flat commission, matching the rate stated throughout the
// app's own copy ("BridgeGuru takes 10%, same as instructors").
export const COMMISSION_RATE = 0.1;

export interface RegistrationFeeInput {
  amount: number;
  region: string;
}

/**
 * Record payment of the annual registration/activation fee shown at the
 * end of every registration flow. BridgeGuru keeps all of it — there's no
 * commission split on a fee paid straight to the platform, unlike a
 * booking payment below.
 * @throws HttpError 402 if the charge itself failed (amount <= 0 today —
 *   see MockPaymentProvider; a real gateway adds real failure reasons).
 */
export async function payRegistrationFee(payerId: string, input: RegistrationFeeInput) {
  const result = await getPaymentProvider().charge(input.amount, "BridgeGuru registration fee");
  if (result.status !== "completed") throw new HttpError(402, "Payment failed");

  return prisma.payment.create({
    data: {
      payerId,
      purpose: "registration_fee",
      amount: input.amount,
      region: input.region,
      status: "completed",
      provider: currentProviderName(),
      providerRef: result.providerRef,
    },
  });
}

export interface BookingChargeInput {
  payerId: string;
  amount: number;
  region: string;
  purpose: Extract<PaymentPurpose, "instructor_booking" | "host_booking">;
  bookingId?: string;
  hostBookingId?: string;
}

/**
 * Charges for a booking and records the Payment row. Always called from
 * inside the same transaction that creates the Booking/HostBooking row
 * (see bookingService.ts's createInstructorBooking / hostBookingService.ts's
 * createHostBooking) — a failed charge then rolls back the slot-capacity
 * increment too, not just the booking, so a declined "payment" never
 * leaves a phantom reservation behind.
 * @throws HttpError 402 if the charge failed — the caller's transaction
 *   throwing this back out is what triggers the rollback.
 */
export async function chargeForBooking(tx: Prisma.TransactionClient, args: BookingChargeInput) {
  const result = await getPaymentProvider().charge(args.amount, `BridgeGuru ${args.purpose.replace("_", " ")}`);
  if (result.status !== "completed") throw new HttpError(402, "Payment failed — booking was not created");

  const commissionAmount = Math.round(args.amount * COMMISSION_RATE);
  const netAmount = args.amount - commissionAmount;

  return tx.payment.create({
    data: {
      payerId: args.payerId,
      purpose: args.purpose,
      amount: args.amount,
      region: args.region,
      status: "completed",
      provider: currentProviderName(),
      providerRef: result.providerRef,
      bookingId: args.bookingId,
      hostBookingId: args.hostBookingId,
      commissionAmount,
      netAmount,
    },
  });
}

/**
 * Refunds the completed payment tied to a cancelled booking, if any, and
 * marks it "refunded". Called from inside the same transaction as the
 * booking cancellation itself (see bookingService.ts's
 * cancelInstructorBooking / hostBookingService.ts's cancelHostBooking) —
 * but deliberately never throws: a failed refund call (declined by the
 * gateway, or — see RazorpayPaymentProvider's own doc comment — a
 * providerRef that isn't yet a real captured payment id) should not block
 * the cancellation itself from going through and freeing the slot. The
 * Payment row simply stays "completed" and is left for manual
 * reconciliation; this is logged so that's visible, not silent.
 */
export async function refundPaymentForBooking(
  tx: Prisma.TransactionClient,
  args: { bookingId?: string; hostBookingId?: string }
): Promise<void> {
  const payment = await tx.payment.findFirst({
    where: {
      status: "completed",
      ...(args.bookingId ? { bookingId: args.bookingId } : {}),
      ...(args.hostBookingId ? { hostBookingId: args.hostBookingId } : {}),
    },
  });
  if (!payment) return; // nothing was ever charged for this booking (or it was already refunded) — nothing to do

  const result = await getPaymentProvider().refund(payment.providerRef, payment.amount);
  if (result.status === "refunded") {
    await tx.payment.update({ where: { id: payment.id }, data: { status: "refunded" } });
  } else {
    logger.warn({ paymentId: payment.id, providerRef: payment.providerRef }, "Refund failed — payment left completed for manual follow-up");
  }
}

/** Every payment the given user has ever made, most recent first — a "my payments" view. */
export async function listPaymentsForPayer(payerId: string) {
  return prisma.payment.findMany({ where: { payerId }, orderBy: { createdAt: "desc" } });
}

type EarningsPayment = Prisma.PaymentGetPayload<{ include: { payer: { select: { displayName: true } } } }>;

export interface EarningsSummary {
  grossTotal: number;
  commissionTotal: number;
  netTotal: number;
  payments: {
    id: string;
    amount: number;
    commissionAmount: number;
    netAmount: number;
    region: string;
    createdAt: Date;
    payerName: string;
  }[];
}

/**
 * An instructor's real earnings, computed live from every completed
 * Payment tied to one of their bookings — powers /instructor-earnings.
 * No payout/bank-transfer machinery yet (see README's Scope section) —
 * this is a ledger of what's been earned, not a payout processor.
 */
export async function getInstructorEarnings(instructorId: string): Promise<EarningsSummary> {
  const payments = await prisma.payment.findMany({
    where: { purpose: "instructor_booking", status: "completed", booking: { instructorId } },
    include: { payer: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
  });
  return summarize(payments);
}

/** Same as getInstructorEarnings, for the host side — powers /host-earnings. */
export async function getHostEarnings(hostId: string): Promise<EarningsSummary> {
  const payments = await prisma.payment.findMany({
    where: { purpose: "host_booking", status: "completed", hostBooking: { hostId } },
    include: { payer: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
  });
  return summarize(payments);
}

function summarize(payments: EarningsPayment[]): EarningsSummary {
  return {
    grossTotal: payments.reduce((a, p) => a + p.amount, 0),
    commissionTotal: payments.reduce((a, p) => a + (p.commissionAmount ?? 0), 0),
    netTotal: payments.reduce((a, p) => a + (p.netAmount ?? 0), 0),
    payments: payments.map((p) => ({
      id: p.id,
      amount: p.amount,
      commissionAmount: p.commissionAmount ?? 0,
      netAmount: p.netAmount ?? 0,
      region: p.region,
      createdAt: p.createdAt,
      payerName: p.payer.displayName,
    })),
  };
}
