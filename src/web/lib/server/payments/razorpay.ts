import "server-only";
/**
 * The thin Razorpay REST + crypto layer. Everything in here is about
 * talking to Razorpay correctly; nothing in here knows what a Booking is.
 * paymentService.ts owns the business lifecycle and calls into this.
 *
 * Hand-rolled over Razorpay's plain REST API rather than the official
 * `razorpay` npm package — same tradeoff the codebase already makes in
 * jaasProvider.ts (hand-rolled JWT) and rateLimit.ts (hand-rolled
 * limiter): a handful of fetch calls and one HMAC is less surface than a
 * dependency, and it keeps the failure modes visible.
 */
import crypto from "crypto";

const API_BASE = "https://api.razorpay.com/v1";

/**
 * Constant-time hex-digest comparison that tolerates malformed input.
 *
 * crypto.timingSafeEqual throws if the two buffers differ in length, so a
 * signature of the wrong size would turn into a 500 instead of a clean
 * rejection — and a thrown-vs-returned difference is itself an oracle
 * telling an attacker their guess had the right shape. Length is compared
 * first and non-hex input is caught, both of which are safe to leak: the
 * length of an HMAC-SHA256 digest is public knowledge.
 */
function safeEqualHex(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  try {
    const bufA = Buffer.from(a, "hex");
    const bufB = Buffer.from(b, "hex");
    // Buffer.from silently drops invalid hex rather than throwing, so a
    // decoded length that doesn't match the input's implies junk went in.
    if (bufA.length !== bufB.length || bufA.length * 2 !== a.length) return false;
    return crypto.timingSafeEqual(bufA, bufB);
  } catch {
    return false;
  }
}

/**
 * Verifies an inbound webhook against the endpoint's shared secret.
 *
 * `rawBody` MUST be the exact bytes Razorpay sent — read the request body
 * as text and verify BEFORE JSON.parse. Verifying a re-serialised object
 * silently fails the moment key order or whitespace differs, which is the
 * single most common way this check gets broken during a refactor
 * (tests/payments.razorpaySignature.test.ts pins that behaviour).
 *
 * An empty secret always rejects: a misconfigured deployment must fail
 * closed, never accept everything.
 */
export function verifyWebhookSignature(rawBody: string, signature: string, secret: string): boolean {
  if (!secret) return false;
  const expected = crypto.createHmac("sha256", secret).update(rawBody, "utf8").digest("hex");
  return safeEqualHex(expected, signature);
}

/**
 * Verifies the handshake Checkout hands back to the browser on success.
 *
 * Razorpay's documented digest is HMAC-SHA256 of `order_id|payment_id`
 * keyed with the API *key secret* (not the webhook secret). Both ids are
 * bound together by the separator, so a signature for one order can't be
 * replayed against another.
 *
 * NOTE: passing this check means "the browser really did complete
 * Checkout", NOT "the money is captured". It is only ever used to give the
 * payer immediate feedback — the webhook is the sole authority for
 * marking a Payment completed. See ADR-003.
 */
export function verifyCheckoutSignature(args: {
  orderId: string;
  paymentId: string;
  signature: string;
  keySecret: string;
}): boolean {
  if (!args.keySecret || !args.orderId || !args.paymentId) return false;
  const expected = crypto
    .createHmac("sha256", args.keySecret)
    .update(`${args.orderId}|${args.paymentId}`, "utf8")
    .digest("hex");
  return safeEqualHex(expected, args.signature);
}

export interface RazorpayConfig {
  keyId: string;
  keySecret: string;
  webhookSecret: string;
}

/** Razorpay credentials from the environment, or null when unconfigured (→ the mock provider takes over). */
export function razorpayConfig(): RazorpayConfig | null {
  const keyId = process.env.RAZORPAY_KEY_ID;
  const keySecret = process.env.RAZORPAY_KEY_SECRET;
  if (!keyId || !keySecret) return null;
  return { keyId, keySecret, webhookSecret: process.env.RAZORPAY_WEBHOOK_SECRET ?? "" };
}

function authHeader(cfg: RazorpayConfig): string {
  return `Basic ${Buffer.from(`${cfg.keyId}:${cfg.keySecret}`).toString("base64")}`;
}

export interface RazorpayOrder {
  id: string;
  amount: number;
  currency: string;
  status: string;
}

/**
 * Creates an Order — the object Checkout needs to collect a payment.
 *
 * `amount` arrives in the region's major unit (₹500), matching Payment.amount
 * and Fee.amount throughout this codebase; Razorpay wants the minor unit,
 * hence *100. That conversion is only correct for currencies with two
 * decimal places, which is why callers are gated to INR for now — see
 * getPaymentProvider() and ADR-003.
 *
 * `receipt` is our own idempotency handle: Razorpay rejects a duplicate
 * receipt on the same account, so passing the Payment row's id means a
 * retried order creation can never produce two orders for one payment.
 */
export async function createOrder(
  cfg: RazorpayConfig,
  args: { amount: number; currency: string; receipt: string; notes?: Record<string, string> }
): Promise<RazorpayOrder> {
  const res = await fetch(`${API_BASE}/orders`, {
    method: "POST",
    headers: { Authorization: authHeader(cfg), "Content-Type": "application/json" },
    body: JSON.stringify({
      amount: Math.round(args.amount * 100),
      currency: args.currency,
      receipt: args.receipt,
      // Auto-capture: without it a successful payment sits `authorized`
      // and silently auto-voids after five days. Manual capture would need
      // a second API call per payment and isn't supported uniformly across
      // UPI, so auto-capture is the right default here (ADR-003 approach C).
      payment_capture: 1,
      notes: args.notes ?? {},
    }),
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Razorpay order creation failed (${res.status}): ${detail.slice(0, 300)}`);
  }
  return (await res.json()) as RazorpayOrder;
}

export interface RazorpayPayment {
  id: string;
  order_id: string | null;
  status: string; // "created" | "authorized" | "captured" | "refunded" | "failed"
  amount: number; // minor units
  currency: string;
  error_description?: string | null;
}

/**
 * Reads a payment straight from Razorpay.
 *
 * Used to re-check state we were told about rather than trusting it — the
 * reconciliation sweep uses this to settle payments whose webhook never
 * arrived (a delivery can be lost; Razorpay's own dashboard is then the
 * only source of truth).
 */
export async function fetchPayment(cfg: RazorpayConfig, paymentId: string): Promise<RazorpayPayment> {
  const res = await fetch(`${API_BASE}/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: authHeader(cfg) },
  });
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    throw new Error(`Razorpay payment fetch failed (${res.status}): ${detail.slice(0, 300)}`);
  }
  return (await res.json()) as RazorpayPayment;
}

/**
 * Refunds against a captured payment id.
 *
 * The id MUST be a `pay_...`, never an `order_...` — Razorpay's refund
 * endpoint is keyed on payments and an order id 404s there. Payment.providerRef
 * is only populated on capture precisely so this can't be called with the
 * wrong one.
 */
export async function refundPayment(
  cfg: RazorpayConfig,
  paymentId: string,
  amount: number
): Promise<{ ok: boolean; detail?: string }> {
  const res = await fetch(`${API_BASE}/payments/${encodeURIComponent(paymentId)}/refund`, {
    method: "POST",
    headers: { Authorization: authHeader(cfg), "Content-Type": "application/json" },
    body: JSON.stringify({ amount: Math.round(amount * 100) }),
  });
  if (res.ok) return { ok: true };
  const detail = await res.text().catch(() => "");
  return { ok: false, detail: detail.slice(0, 300) };
}
