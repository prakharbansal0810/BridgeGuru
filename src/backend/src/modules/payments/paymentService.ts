// Payment recording + earnings aggregation. See paymentProvider.ts's header
// comment for the "simulated for now" decision — everything here is the
// real, permanent shape (schema, commission math, earnings ledger); only
// the actual charge() call underneath is a stand-in.
import { Prisma, PaymentPurpose } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../middleware/errorHandler";
import { getPaymentProvider } from "./paymentProvider";

// BridgeOS's flat commission, matching the rate stated throughout the
// prototype's own copy ("BridgeOS takes 10%, same as instructors").
export const COMMISSION_RATE = 0.1;

export interface RegistrationFeeInput {
  amount: number;
  region: string;
}

/**
 * Record payment of the annual registration/activation fee shown at the
 * end of every registration flow. BridgeOS keeps all of it — there's no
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
      providerRef: result.providerRef,
      bookingId: args.bookingId,
      hostBookingId: args.hostBookingId,
      commissionAmount,
      netAmount,
    },
  });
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
 * Payment tied to one of their bookings — powers instructor-earnings.html.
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

/** Same as getInstructorEarnings, for the host side — powers host-earnings.html. */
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
