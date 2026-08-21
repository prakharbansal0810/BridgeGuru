import crypto from "crypto";
import { describe, expect, it } from "vitest";

import { verifyCheckoutSignature, verifyWebhookSignature } from "@/lib/server/payments/razorpay";

// Pure-crypto tests: no database, no network, no Razorpay account. These
// cover the one piece of this integration where a mistake is not a bug but
// a hole — anything that accepts an unverified payload lets an attacker
// mint "payment captured" events and get free bookings.

const WEBHOOK_SECRET = "whsec_test_2f8a1c";
const KEY_SECRET = "rzp_secret_test_9d3b";

function sign(body: string, secret: string): string {
  return crypto.createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifyWebhookSignature", () => {
  const body = JSON.stringify({ event: "payment.captured", payload: { payment: { entity: { id: "pay_123" } } } });

  it("accepts a signature produced with the shared secret", () => {
    expect(verifyWebhookSignature(body, sign(body, WEBHOOK_SECRET), WEBHOOK_SECRET)).toBe(true);
  });

  it("rejects a body tampered with after signing", () => {
    const signature = sign(body, WEBHOOK_SECRET);
    const tampered = body.replace("pay_123", "pay_evil");
    expect(verifyWebhookSignature(tampered, signature, WEBHOOK_SECRET)).toBe(false);
  });

  it("rejects a signature produced with a different secret", () => {
    expect(verifyWebhookSignature(body, sign(body, "whsec_attacker"), WEBHOOK_SECRET)).toBe(false);
  });

  // timingSafeEqual throws on length mismatch — a signature of the wrong
  // length must come back false, not blow up into a 500 that tells the
  // caller their guess was at least the wrong shape.
  it("rejects a malformed signature without throwing", () => {
    expect(verifyWebhookSignature(body, "abc", WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, "", WEBHOOK_SECRET)).toBe(false);
    expect(verifyWebhookSignature(body, "zz".repeat(32), WEBHOOK_SECRET)).toBe(false);
  });

  it("rejects everything when the secret is unset", () => {
    expect(verifyWebhookSignature(body, sign(body, WEBHOOK_SECRET), "")).toBe(false);
    expect(verifyWebhookSignature(body, sign(body, ""), "")).toBe(false);
  });

  // Signing the parsed-and-reserialised object instead of the raw bytes is
  // the classic way this check silently stops working: key order and
  // whitespace change the digest even though the JSON is equivalent.
  it("is computed over raw bytes, not a reserialised object", () => {
    // A sender that pretty-prints (or merely spaces differently) produces
    // bytes that JSON.stringify(JSON.parse(...)) will not reproduce, even
    // though the two parse to an equal object. Verifying the reserialised
    // form would reject this legitimate delivery — and, in the general
    // case, accept payloads whose raw bytes were never signed.
    const raw = '{ "event": "payment.captured", "amount": 50000 }';
    const signature = sign(raw, WEBHOOK_SECRET);
    const reserialised = JSON.stringify(JSON.parse(raw));
    expect(reserialised).not.toBe(raw);
    expect(verifyWebhookSignature(raw, signature, WEBHOOK_SECRET)).toBe(true);
    expect(verifyWebhookSignature(reserialised, signature, WEBHOOK_SECRET)).toBe(false);
  });
});

describe("verifyCheckoutSignature", () => {
  const orderId = "order_ABC123";
  const paymentId = "pay_XYZ789";
  const valid = sign(`${orderId}|${paymentId}`, KEY_SECRET);

  it("accepts Razorpay's documented order_id|payment_id digest", () => {
    expect(verifyCheckoutSignature({ orderId, paymentId, signature: valid, keySecret: KEY_SECRET })).toBe(true);
  });

  it("rejects a signature bound to a different order", () => {
    const other = sign(`order_OTHER|${paymentId}`, KEY_SECRET);
    expect(verifyCheckoutSignature({ orderId, paymentId, signature: other, keySecret: KEY_SECRET })).toBe(false);
  });

  // Swapping the two ids round still produces a valid-looking HMAC of the
  // same two strings — the separator and order are what bind a payment to
  // its order, so the check has to be sensitive to them.
  it("rejects the order and payment ids swapped", () => {
    const swapped = sign(`${paymentId}|${orderId}`, KEY_SECRET);
    expect(verifyCheckoutSignature({ orderId, paymentId, signature: swapped, keySecret: KEY_SECRET })).toBe(false);
  });

  it("rejects a malformed signature without throwing", () => {
    expect(verifyCheckoutSignature({ orderId, paymentId, signature: "nope", keySecret: KEY_SECRET })).toBe(false);
  });
});
