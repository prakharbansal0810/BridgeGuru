import "server-only";
// Payment recording + earnings aggregation.
//
// ADR-003: a payment is now a two-step story. Step one reserves whatever
// the payer is buying and records a `pending` Payment row; step two — a
// signature-verified webhook — is the ONLY thing that turns it into
// `completed`. Nothing in this file ever marks money received on the
// strength of something the browser said.
import { Prisma, PaymentPurpose } from "@prisma/client";
import { HttpError } from "../http";
import { logger } from "../logger";
import { prisma } from "../db";
import { PAYMENT_HOLD_MINUTES } from "../../api/types";
import type { Slot } from "../booking/occurrences";
import { releaseReservation } from "../booking/slotCapacity";
import { currentProviderName, getPaymentProvider } from "./paymentProvider";
import { BRAND_NAME } from "@/lib/brand";

// BridgeGuru's flat commission, matching the rate stated throughout the
// app's own copy ("BridgeGuru takes 10%, same as instructors").
export const COMMISSION_RATE = 0.1;

/**
 * How long a reservation is held while the payer completes Checkout.
 *
 * Generous on purpose: UPI — the dominant method in this app's primary
 * market — routes the payer out to a separate app to authenticate, and
 * bank-side delays of several minutes are ordinary rather than
 * exceptional. Too short and real paying customers lose the seat they are
 * mid-way through buying, which is a far worse failure than a seat held
 * fifteen minutes too long.
 *
 * Re-exported from the shared constant the booking UI also quotes, so the
 * number the user is told and the number enforced here cannot drift apart.
 */
export const PAYMENT_WINDOW_MINUTES = PAYMENT_HOLD_MINUTES;

/** What a caller must hand the browser to open Checkout. Contains no secret. */
export interface CheckoutHandoff {
  orderId: string;
  keyId: string;
  amount: number;
  currency: string;
  /** Our own Payment row id — what the browser polls to learn the outcome. */
  paymentId: string;
}

/** A charge that was started: the row, plus Checkout details when one is needed. */
export interface StartedCharge {
  payment: Prisma.PaymentGetPayload<Record<string, never>>;
  checkout?: CheckoutHandoff;
}

async function regionCurrency(code: string): Promise<string> {
  const region = await prisma.region.findUnique({ where: { code } });
  // An unknown region can't be charged in a currency we don't know; INR is
  // the app's default and routes to the real gateway, so fall back to
  // something unmistakably not-real instead of guessing.
  return region?.currency ?? "XXX";
}

function expiryFrom(now: Date): Date {
  return new Date(now.getTime() + PAYMENT_WINDOW_MINUTES * 60 * 1000);
}

export interface RegistrationFeeInput {
  amount: number;
  region: string;
}

/**
 * Record payment of the annual registration/activation fee. BridgeGuru
 * keeps all of it — no commission split on a fee paid straight to the
 * platform, unlike a booking payment below.
 *
 * Holds no slot capacity, so there is nothing to release if it is never
 * paid; an abandoned registration fee simply stays `pending` forever and
 * is reaped for tidiness, not correctness.
 *
 * @throws HttpError 402 if the gateway refused the charge outright.
 */
export async function payRegistrationFee(payerId: string, input: RegistrationFeeInput): Promise<StartedCharge> {
  const currency = await regionCurrency(input.region);
  const provider = getPaymentProvider(currency);

  const payment = await prisma.payment.create({
    data: {
      payerId,
      purpose: "registration_fee",
      amount: input.amount,
      region: input.region,
      status: "pending",
      provider: provider.name,
      expiresAt: expiryFrom(new Date()),
    },
  });

  return settleIntent(payment.id, provider, {
    amount: input.amount,
    currency,
    description: `${BRAND_NAME} registration fee`,
  });
}

export interface BookingChargeInput {
  payerId: string;
  amount: number;
  region: string;
  /** ISO 4217 for the region — decides which provider the row is tagged with. */
  currency: string;
  purpose: Extract<PaymentPurpose, "instructor_booking" | "host_booking">;
  bookingId?: string;
  hostBookingId?: string;
}

/**
 * Records the `pending` Payment row for a booking, inside the same
 * transaction that reserved the slot.
 *
 * Note what is NOT here any more: the gateway call. Creating a Razorpay
 * order is a network round-trip, and holding a database transaction open
 * across one is how connection pools get exhausted under load. The
 * transaction now does only local work — reserve, insert — and
 * startBookingCharge() below performs the network step after it commits.
 */
export async function recordPendingBookingPayment(tx: Prisma.TransactionClient, args: BookingChargeInput) {
  const commissionAmount = Math.round(args.amount * COMMISSION_RATE);
  const netAmount = args.amount - commissionAmount;

  return tx.payment.create({
    data: {
      payerId: args.payerId,
      purpose: args.purpose,
      amount: args.amount,
      region: args.region,
      status: "pending",
      provider: currentProviderName(args.currency),
      bookingId: args.bookingId,
      hostBookingId: args.hostBookingId,
      commissionAmount,
      netAmount,
      expiresAt: expiryFrom(new Date()),
    },
  });
}

/**
 * Performs the gateway step for an already-recorded pending payment and
 * settles the row accordingly. Runs OUTSIDE any transaction.
 *
 * On failure the reservation is released immediately rather than left for
 * the reaper: the payer is still on the page and deserves to be told now,
 * and the seat should go back on sale straight away.
 */
export async function startBookingCharge(paymentId: string, currency: string): Promise<StartedCharge> {
  const provider = getPaymentProvider(currency);
  const payment = await prisma.payment.findUniqueOrThrow({ where: { id: paymentId } });
  return settleIntent(payment.id, provider, {
    amount: payment.amount,
    currency,
    description: `${BRAND_NAME} ${payment.purpose.replace("_", " ")}`,
  });
}

/**
 * Shared tail of both entry points: ask the provider to start the charge,
 * then write down whatever it said.
 *
 * Three outcomes. A synchronous provider (the mock) completes the row and
 * activates the booking right here. A real gateway records the order id
 * and leaves the row pending for the webhook. Anything thrown — the
 * gateway is down, the account is misconfigured — fails the row, releases
 * the reservation, and surfaces a 502 rather than leaving a customer
 * holding a seat against a payment that can never arrive.
 */
async function settleIntent(
  paymentId: string,
  provider: ReturnType<typeof getPaymentProvider>,
  args: { amount: number; currency: string; description: string }
): Promise<StartedCharge> {
  let intent;
  try {
    intent = await provider.createChargeIntent({ ...args, receipt: paymentId });
  } catch (err) {
    logger.error({ err, paymentId }, "Gateway refused to start the charge");
    await failPayment(paymentId, "gateway_unavailable");
    throw new HttpError(502, "Payment gateway is unavailable — please try again");
  }

  if (intent.status === "failed") {
    await failPayment(paymentId, "rejected_at_creation");
    throw new HttpError(402, "Payment failed");
  }

  if (intent.status === "completed") {
    const payment = await confirmPayment(paymentId, intent.providerRef);
    return { payment };
  }

  const payment = await prisma.payment.update({
    where: { id: paymentId },
    data: { providerOrderId: intent.providerOrderId },
  });
  return {
    payment,
    checkout: {
      paymentId,
      orderId: intent.providerOrderId as string,
      // Publishable half of the credential pair — safe for the browser.
      keyId: process.env.RAZORPAY_KEY_ID as string,
      amount: payment.amount,
      currency: args.currency,
    },
  };
}

/**
 * Marks a payment completed and activates whatever it was holding.
 *
 * Idempotent by construction: the update is conditioned on the row still
 * being `pending`, so a replayed webhook updates zero rows and returns the
 * already-completed payment untouched. Without that condition a retry
 * would re-stamp capturedAt and re-activate a booking a user had since
 * cancelled.
 */
export async function confirmPayment(paymentId: string, providerRef: string | null) {
  const settled = await prisma.$transaction(async (tx) => {
    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: "pending" },
      data: { status: "completed", providerRef, capturedAt: new Date(), expiresAt: null },
    });
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (updated.count === 0) return payment; // already settled — nothing further to do

    if (payment.bookingId) {
      await tx.booking.updateMany({
        where: { id: payment.bookingId, status: "pending_payment" },
        data: { status: "active" },
      });
    }
    if (payment.hostBookingId) {
      await tx.hostBooking.updateMany({
        where: { id: payment.hostBookingId, status: "pending_payment" },
        data: { status: "active" },
      });
    }
    return payment;
  });

  // Nothing more to do for the ordinary path: the payment was pending and
  // is now completed.
  if (settled.status !== "failed" || !providerRef) return settled;

  // It was already settled as failed — the reaper got there first, or the
  // gateway reported a failure — yet money has now been captured against
  // it. Recover: honour it if the seat is still there, refund if not.
  const mustRefund = await reclaimOrRefundLateCapture(settled.id, providerRef);
  if (!mustRefund) return prisma.payment.findUniqueOrThrow({ where: { id: settled.id } });

  const currency = await regionCurrency(settled.region);
  const result = await getPaymentProvider(currency).refund(providerRef, settled.amount);
  if (result.status === "refunded") {
    return prisma.payment.update({ where: { id: settled.id }, data: { status: "refunded" } });
  }
  // Refund refused. The row stays `completed`, which is the honest state —
  // we are holding this person's money — and is exactly what a
  // reconciliation sweep should surface.
  logger.error(
    { paymentId: settled.id, providerRef },
    "Could not refund a late capture — money is held against no booking, needs manual follow-up"
  );
  return prisma.payment.findUniqueOrThrow({ where: { id: settled.id } });
}

/**
 * Handles a capture that arrives after the reservation already expired.
 *
 * Webhook deliveries can be lost or delayed, and Razorpay retries for
 * hours. By the time a late `payment.captured` lands, the reaper may have
 * failed the payment and released the seat — but the money HAS moved. The
 * pending-only guard on confirmPayment makes that event a no-op, so
 * without this the app quietly keeps money it gave nothing for.
 *
 * There are only two acceptable outcomes, and this picks whichever is
 * still possible: give the payer the seat they bought, or give the money
 * back. Never neither.
 *
 * @returns whether the caller must issue a refund (the seat is gone).
 */
async function reclaimOrRefundLateCapture(paymentId: string, providerRef: string): Promise<boolean> {
  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    // Only a payment the reaper (or a gateway failure) already settled.
    if (payment.status !== "failed") return false;

    const settle = (extra: Record<string, unknown> = {}) =>
      tx.payment.update({
        where: { id: paymentId },
        data: { status: "completed", providerRef, capturedAt: new Date(), failureReason: null, ...extra },
      });

    // Registration fee — holds no capacity, so a late capture is simply a
    // successful payment that took the scenic route.
    if (!payment.bookingId && !payment.hostBookingId) {
      await settle();
      return false;
    }

    if (payment.bookingId) {
      const booking = await tx.booking.findUnique({ where: { id: payment.bookingId } });
      if (!booking) return refundInstead();

      const profile = await tx.instructorProfile.findUnique({ where: { userId: booking.instructorId } });
      if (!profile) return refundInstead();

      const slots = profile.slots as unknown as Slot[];
      const roomForAll = booking.slotIndices.every((idx) => {
        const slot = slots[idx];
        return slot && slot.enrolled < slot.cap;
      });
      if (!roomForAll) return refundInstead();

      // Re-take the seats and honour the booking.
      const updated = slots.map((slot, idx) =>
        booking.slotIndices.includes(idx) ? { ...slot, enrolled: slot.enrolled + 1 } : slot
      );
      await tx.instructorProfile.update({
        where: { userId: booking.instructorId },
        data: { slots: updated as unknown as Prisma.InputJsonValue },
      });
      await tx.booking.update({ where: { id: booking.id }, data: { status: "active" } });
      await settle();
      return false;
    }

    const hostBooking = await tx.hostBooking.findUnique({ where: { id: payment.hostBookingId as string } });
    if (!hostBooking) return refundInstead();

    const hostProfile = await tx.hostProfile.findUnique({ where: { userId: hostBooking.hostId } });
    const hostSlots = (hostProfile?.slots ?? []) as unknown as Slot[];
    const hostSlot = hostSlots[hostBooking.slotIndex];
    if (!hostProfile || !hostSlot || hostSlot.enrolled >= hostSlot.cap) return refundInstead();

    await tx.hostProfile.update({
      where: { userId: hostBooking.hostId },
      data: {
        slots: hostSlots.map((s, idx) =>
          idx === hostBooking.slotIndex ? { ...s, enrolled: s.enrolled + 1 } : s
        ) as unknown as Prisma.InputJsonValue,
      },
    });
    await tx.hostBooking.update({ where: { id: hostBooking.id }, data: { status: "active" } });
    await settle();
    return false;

    // The seat is genuinely gone. Record the capture honestly — the money
    // did arrive — and tell the caller to refund it. Marked `completed`
    // here rather than straight to `refunded` so that a refund which then
    // fails leaves a row that reads as "we hold this money", which is the
    // truth and is what reconciliation needs to see.
    async function refundInstead(): Promise<boolean> {
      await settle();
      logger.warn(
        { paymentId, providerRef },
        "Late capture arrived after the seat was gone — refunding"
      );
      return true;
    }
  });
}

/**
 * Marks a payment failed and gives back anything it was holding.
 * Same pending-only guard as confirmPayment, for the same reason.
 */
export async function failPayment(paymentId: string, reason: string) {
  return prisma.$transaction(async (tx) => {
    const updated = await tx.payment.updateMany({
      where: { id: paymentId, status: "pending" },
      data: { status: "failed", failureReason: reason, expiresAt: null },
    });
    const payment = await tx.payment.findUniqueOrThrow({ where: { id: paymentId } });
    if (updated.count === 0) return payment;

    await releaseReservation(tx, payment, "expired");
    return payment;
  });
}

/** Looks a pending payment up by the gateway's order id — the webhook's entry point. */
export async function findPaymentByOrderId(orderId: string) {
  return prisma.payment.findUnique({ where: { providerOrderId: orderId } });
}

/**
 * Refunds the completed payment tied to a cancelled booking, if any.
 *
 * Deliberately never throws: a failed refund must not block the
 * cancellation itself from freeing the slot. The row stays `completed` and
 * is logged for manual reconciliation.
 *
 * Skips rows with no providerRef — a `pending` payment was never captured,
 * so there is nothing to refund, and asking the gateway to refund an
 * uncaptured charge is an error, not a no-op.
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
  if (!payment) return; // nothing was ever captured for this booking

  if (!payment.providerRef) {
    logger.warn({ paymentId: payment.id }, "Completed payment has no gateway reference — cannot refund");
    return;
  }

  const currency = await regionCurrency(payment.region);
  const result = await getPaymentProvider(currency).refund(payment.providerRef, payment.amount);
  if (result.status === "refunded") {
    await tx.payment.update({ where: { id: payment.id }, data: { status: "refunded" } });
  } else {
    logger.warn(
      { paymentId: payment.id, providerRef: payment.providerRef },
      "Refund failed — payment left completed for manual follow-up"
    );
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
 * An instructor's real earnings, computed live from every COMPLETED
 * Payment tied to one of their bookings — powers /instructor-earnings.
 *
 * The `status: "completed"` filter is load-bearing now in a way it wasn't
 * before ADR-003: pending rows represent money that has not moved, and
 * counting them would show instructors earnings for abandoned checkouts.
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

export { regionCurrency };
