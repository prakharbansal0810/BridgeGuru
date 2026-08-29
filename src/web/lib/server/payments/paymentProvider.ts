import "server-only";
// Same seam pattern as emailProvider.ts/smsProvider.ts/jaasProvider.ts:
// everything else in the app calls getPaymentProvider(currency) and never
// knows or cares which concrete implementation is behind it.
//
// ADR-003 changed the SHAPE of this seam, not just its contents. A real
// gateway cannot answer "did this succeed?" synchronously — the payer has
// to leave, authenticate with their bank or UPI app, and come back — so
// the interface is now "start a charge and tell me what to hand the
// client", with confirmation arriving later via webhook. The mock still
// settles instantly; callers distinguish the two by ChargeIntent.status
// rather than by knowing which provider they got.
import { logger } from "../logger";
import { createOrder, razorpayConfig, refundPayment } from "./razorpay";

/** What starting a charge produced. */
export interface ChargeIntent {
  /**
   * Gateway order id the client needs to open Checkout, or null when the
   * provider settled without any client-side step (the mock).
   */
  providerOrderId: string | null;
  /**
   * The refundable gateway reference. Populated immediately by providers
   * that settle synchronously; null for a real gateway until a capture is
   * confirmed, because until then no such reference exists.
   */
  providerRef: string | null;
  /** `pending` means money has NOT moved and a webhook decides the outcome. */
  status: "pending" | "completed" | "failed";
}

export interface RefundResult {
  status: "refunded" | "failed";
}

export interface PaymentProvider {
  /** Stored on Payment.provider so historical rows stay accurate if config changes later. */
  readonly name: string;
  createChargeIntent(args: {
    amount: number;
    currency: string;
    /** Our Payment row id — doubles as the gateway-side idempotency handle. */
    receipt: string;
    description: string;
  }): Promise<ChargeIntent>;
  refund(providerRef: string, amount: number): Promise<RefundResult>;
}

// Deliberately, on direct user request: no real gateway integration for
// regions this app can't charge properly yet. "Charging" here means
// recording that a charge happened — instantly, always successfully for
// any positive amount — so the rest of the booking workflow stays
// exercisable end to end without a live account.
class MockPaymentProvider implements PaymentProvider {
  readonly name = "mock";

  async createChargeIntent(args: { amount: number }): Promise<ChargeIntent> {
    if (!Number.isFinite(args.amount) || args.amount <= 0) {
      return { providerOrderId: null, providerRef: null, status: "failed" };
    }
    return {
      providerOrderId: null,
      providerRef: `mock_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`,
      status: "completed",
    };
  }

  async refund(providerRef: string): Promise<RefundResult> {
    if (!providerRef) return { status: "failed" };
    return { status: "refunded" };
  }
}

/**
 * The real thing. Creates an Order and stops there — the payer completes
 * Checkout in their browser and Razorpay tells us the outcome by webhook.
 * Nothing here ever returns "completed": this class cannot know that.
 */
class RazorpayPaymentProvider implements PaymentProvider {
  readonly name = "razorpay";

  constructor(private cfg: NonNullable<ReturnType<typeof razorpayConfig>>) {}

  async createChargeIntent(args: {
    amount: number;
    currency: string;
    receipt: string;
    description: string;
  }): Promise<ChargeIntent> {
    if (!Number.isFinite(args.amount) || args.amount <= 0) {
      return { providerOrderId: null, providerRef: null, status: "failed" };
    }
    const order = await createOrder(this.cfg, {
      amount: args.amount,
      currency: args.currency,
      receipt: args.receipt,
      notes: { description: args.description },
    });
    return { providerOrderId: order.id, providerRef: null, status: "pending" };
  }

  async refund(providerRef: string, amount: number): Promise<RefundResult> {
    if (!providerRef) return { status: "failed" };
    const res = await refundPayment(this.cfg, providerRef, amount);
    if (!res.ok) {
      logger.warn({ providerRef, detail: res.detail }, "Razorpay refund rejected");
      return { status: "failed" };
    }
    return { status: "refunded" };
  }
}

/**
 * Currencies the real gateway is allowed to handle.
 *
 * Two independent reasons this is INR-only today, both from ADR-003:
 * accepting anything else needs international payments enabled on the
 * Razorpay account, and the major→minor conversion in razorpay.ts assumes
 * two decimal places, which is wrong for currencies like JPY and KWD.
 * Widening this set means fixing both, not just editing this line.
 */
const REAL_GATEWAY_CURRENCIES = new Set(["INR"]);

/**
 * Picks the provider for one charge. Falls back to the mock — never to an
 * error — so an unconfigured deployment or an out-of-scope currency keeps
 * working exactly as it did before this integration existed.
 */
export function getPaymentProvider(currency: string): PaymentProvider {
  // Pilot kill switch (ADR-004). Checked FIRST, so it overrides a fully
  // configured live gateway — that is the entire point: it lets a pilot run
  // on a deployment that already holds real, verified credentials instead
  // of stripping the secrets out and having to re-verify them at
  // production time. Removing this one variable is the whole cutover.
  //
  // Compared against the exact string on purpose. An unrecognised value
  // must NOT disable payments: a typo in a production manifest should be
  // inert, not a silent outage where every booking is quietly free.
  if (process.env.PAYMENTS_MODE === "simulated") return new MockPaymentProvider();

  const cfg = razorpayConfig();
  if (cfg && REAL_GATEWAY_CURRENCIES.has(currency)) return new RazorpayPaymentProvider(cfg);
  return new MockPaymentProvider();
}

/** Which provider a payment is being recorded through — tags Payment.provider. */
export function currentProviderName(currency: string): string {
  return getPaymentProvider(currency).name;
}
