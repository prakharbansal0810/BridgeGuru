import { NextRequest, NextResponse } from "next/server";

import { withRoute } from "@/lib/server/http";
import { logger } from "@/lib/server/logger";
import { prisma } from "@/lib/server/db";
import { confirmPayment, failPayment, findPaymentByOrderId } from "@/lib/server/payments/paymentService";
import { razorpayConfig, verifyWebhookSignature } from "@/lib/server/payments/razorpay";

// POST /api/payments/razorpay/webhook — the ONLY thing in this app that may
// declare money received. Everything a browser tells us about a payment is
// advisory; this is the record.
//
// Unauthenticated by design: the caller is Razorpay, not a signed-in user.
// The HMAC over the raw body IS the authentication, which is why an
// unverified request must never reach a database write.

/** Razorpay's `payload.payment.entity`, narrowed to what this route needs. */
interface PaymentEntity {
  id?: string;
  order_id?: string | null;
  error_description?: string | null;
}

export const POST = withRoute(async (req: NextRequest) => {
  const cfg = razorpayConfig();
  if (!cfg || !cfg.webhookSecret) {
    // Fail closed. A deployment without a webhook secret cannot verify
    // anything, and accepting unverified capture events would be strictly
    // worse than accepting none.
    logger.error("Razorpay webhook received but no webhook secret is configured");
    return NextResponse.json({ error: "Webhook not configured" }, { status: 503 });
  }

  // Raw bytes, read before any parsing — the signature covers exactly what
  // was sent, and a reserialised object will not reproduce it.
  const raw = await req.text();
  const signature = req.headers.get("x-razorpay-signature") ?? "";
  if (!verifyWebhookSignature(raw, signature, cfg.webhookSecret)) {
    logger.warn({ signaturePresent: Boolean(signature) }, "Rejected Razorpay webhook with invalid signature");
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  const body = JSON.parse(raw) as { event?: string; payload?: { payment?: { entity?: PaymentEntity } } };
  const eventType = body.event ?? "unknown";
  const entity = body.payload?.payment?.entity ?? {};
  const orderId = entity.order_id ?? null;

  // Razorpay's own event id is the dedupe key. Falling back to a
  // synthesised one keeps a delivery without the header processable while
  // still deduping on the thing that actually identifies the payment.
  const eventId = req.headers.get("x-razorpay-event-id") ?? `${eventType}:${entity.id ?? orderId ?? raw.length}`;

  // Claim the event first. The unique primary key is what makes a retried
  // delivery a no-op — if this insert loses the race, another delivery of
  // the same event already did (or is doing) the work.
  try {
    await prisma.webhookEvent.create({
      data: { id: eventId, provider: "razorpay", eventType, payload: JSON.parse(raw) },
    });
  } catch {
    // Already seen. Answer 200 so Razorpay stops retrying — a duplicate is
    // a success from its point of view, not an error to escalate.
    logger.info({ eventId, eventType }, "Ignoring duplicate Razorpay webhook");
    return NextResponse.json({ ok: true, duplicate: true });
  }

  const payment = orderId ? await findPaymentByOrderId(orderId) : null;
  if (!payment) {
    // A capture for an order this app never created. Accepted so Razorpay
    // stops retrying, but nothing is written: a webhook must never be able
    // to conjure a Payment row into existence.
    logger.warn({ eventId, eventType, orderId }, "Razorpay webhook for an unknown order — ignored");
    await markProcessed(eventId);
    return NextResponse.json({ ok: true, ignored: "unknown-order" });
  }

  switch (eventType) {
    case "payment.captured":
      await confirmPayment(payment.id, entity.id ?? null);
      break;
    case "payment.failed":
      await failPayment(payment.id, entity.error_description ?? "gateway_reported_failure");
      break;
    default:
      // Everything else (order.paid, refund.processed, ...) is recorded in
      // webhook_events for reconciliation but drives no state change here.
      logger.info({ eventId, eventType }, "Razorpay webhook recorded, no handler");
  }

  await markProcessed(eventId);
  return NextResponse.json({ ok: true });
});

async function markProcessed(eventId: string): Promise<void> {
  await prisma.webhookEvent.update({ where: { id: eventId }, data: { processedAt: new Date() } });
}
