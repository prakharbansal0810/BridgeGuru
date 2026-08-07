import "server-only";
// Same seam pattern as emailProvider.ts/smsProvider.ts/jaasProvider.ts:
// everything else in the app calls getPaymentProvider().charge(...) /
// .refund(...) and never knows or cares which concrete implementation is
// behind it. Unconfigured (no RAZORPAY_KEY_ID/RAZORPAY_KEY_SECRET) falls
// back to MockPaymentProvider — local dev and tests never need a real
// Razorpay account, matching every other provider in this codebase.
export interface ChargeResult {
  providerRef: string;
  status: "completed" | "failed";
}

export interface RefundResult {
  status: "refunded" | "failed";
}

export interface PaymentProvider {
  charge(amountMinorOrMajor: number, description: string): Promise<ChargeResult>;
  refund(providerRef: string, amountMinorOrMajor: number): Promise<RefundResult>;
}

// Deliberately, on direct user request: no real gateway integration by
// default. "Charging" here means recording that a charge happened —
// instantly, always successfully for any positive amount — so the rest of
// the booking/registration workflow (which table rows get written, what an
// instructor's earnings page shows) can be built and tested for real, with
// the actual money-movement swapped in via RazorpayPaymentProvider below
// once real credentials are configured.
class MockPaymentProvider implements PaymentProvider {
  async charge(amount: number, _description: string): Promise<ChargeResult> {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { providerRef: "", status: "failed" };
    }
    return { providerRef: `mock_${Date.now()}_${Math.random().toString(36).slice(2, 10)}`, status: "completed" };
  }

  async refund(providerRef: string, _amount: number): Promise<RefundResult> {
    if (!providerRef) return { status: "failed" };
    return { status: "refunded" };
  }
}

// Real Razorpay integration — activated by setting RAZORPAY_KEY_ID and
// RAZORPAY_KEY_SECRET (get both from https://dashboard.razorpay.com/app/keys;
// test-mode keys work for everything below without moving real money).
// Uses fetch() directly against Razorpay's plain REST API rather than the
// official `razorpay` npm package — same "small hand-rolled piece over a
// dependency for one call site" tradeoff as jaasProvider.ts's hand-rolled
// JWT signing and rateLimit.ts's hand-rolled limiter.
//
// IMPORTANT — what this does and doesn't cover today:
//   charge() creates a real Razorpay Order (a genuine, verifiable API call
//   — test-mode keys can create orders with no funded account or real
//   card). It does NOT collect a real card/UPI payment: Razorpay requires
//   a client-side step (Checkout.js, or a Payment Link opened by the
//   payer) for actual money to move, plus a webhook or client callback to
//   confirm capture. This app has no such client-side payment UI yet (the
//   whole "Pay & book" flow is currently a same-request server call, same
//   as MockPaymentProvider) — wiring that up is a separate, larger pass
//   (Checkout.js script + order-id handoff to the client + a webhook
//   route verifying Razorpay's signature before marking a Payment
//   "completed"). Treat charge()'s "completed" here the same way as the
//   mock's: the order/intent to charge succeeded, not proof a card was
//   ever debited. refund() correspondingly only succeeds against a
//   providerRef that is a real *payment* id (not an order id) — i.e. once
//   the client-capture step above exists. Until then, wire it up and
//   unit-test it against the real API shape now so swapping in the
//   client-side half later doesn't touch this file again.
//
// Currency: hardcoded to INR (paise = amount * 100) — matching this app's
// primary market (REGION="IN" default throughout) and Razorpay's own
// strongest support. Multi-currency (the AE/AU/CN/FR/GB/PL/SG/US region
// options elsewhere in the app) is out of scope for this pass.
class RazorpayPaymentProvider implements PaymentProvider {
  constructor(
    private keyId: string,
    private keySecret: string
  ) {}

  private authHeader(): string {
    return `Basic ${Buffer.from(`${this.keyId}:${this.keySecret}`).toString("base64")}`;
  }

  async charge(amount: number, description: string): Promise<ChargeResult> {
    if (!Number.isFinite(amount) || amount <= 0) {
      return { providerRef: "", status: "failed" };
    }
    try {
      const res = await fetch("https://api.razorpay.com/v1/orders", {
        method: "POST",
        headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({
          amount: Math.round(amount * 100),
          currency: "INR",
          receipt: `bridgeguru_${Date.now()}`,
          payment_capture: 1,
          notes: { description },
        }),
      });
      if (!res.ok) return { providerRef: "", status: "failed" };
      const order = (await res.json()) as { id: string };
      return { providerRef: order.id, status: "completed" };
    } catch {
      return { providerRef: "", status: "failed" };
    }
  }

  async refund(providerRef: string, amount: number): Promise<RefundResult> {
    if (!providerRef) return { status: "failed" };
    try {
      const res = await fetch(`https://api.razorpay.com/v1/payments/${providerRef}/refund`, {
        method: "POST",
        headers: { Authorization: this.authHeader(), "Content-Type": "application/json" },
        body: JSON.stringify({ amount: Math.round(amount * 100) }),
      });
      return { status: res.ok ? "refunded" : "failed" };
    } catch {
      return { status: "failed" };
    }
  }
}

export function getPaymentProvider(): PaymentProvider {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (keyId && keySecret) return new RazorpayPaymentProvider(keyId, keySecret);
  return new MockPaymentProvider();
}

/** Which provider a payment was recorded through — tags Payment.provider so historical rows stay accurate even if env config changes later. */
export function currentProviderName(): string {
  return process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET ? "razorpay" : "mock";
}
