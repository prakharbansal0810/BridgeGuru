/**
 * Browser half of the Razorpay flow (ADR-003).
 *
 * The server hands back a CheckoutHandoff; this opens Razorpay's hosted
 * Checkout with it and then waits for the payment to actually settle.
 *
 * The important thing this module does NOT do is trust its own success
 * callback. Razorpay calls `handler` as soon as the payer finishes, which
 * happens before — sometimes well before — the capture webhook reaches our
 * server. Treating that callback as "paid" is exactly the mistake that
 * lets a booking activate against money that never arrived. So the
 * callback only stops the spinner spinning for the wrong reason; the
 * verdict comes from polling our own record.
 */
import { get } from "./api/client";
import { BRAND_NAME } from "./brand";

const CHECKOUT_SCRIPT = "https://checkout.razorpay.com/v1/checkout.js";

export interface CheckoutHandoff {
  orderId: string;
  keyId: string;
  amount: number;
  currency: string;
  /** Our own Payment row id — polled to learn the real outcome. */
  paymentId: string;
}

export type CheckoutOutcome =
  | { status: "completed" }
  | { status: "failed"; reason: string | null }
  /** Payer closed Checkout without paying. The reservation is still held, for now. */
  | { status: "dismissed" }
  /** Settled neither way before we gave up watching — not a failure, just unknown yet. */
  | { status: "pending" };

interface RazorpayInstance {
  open(): void;
}
interface RazorpayConstructor {
  new (options: Record<string, unknown>): RazorpayInstance;
}
declare global {
  interface Window {
    Razorpay?: RazorpayConstructor;
  }
}

let scriptPromise: Promise<void> | null = null;

/** Loads Checkout.js once per page, reusing the same promise for concurrent callers. */
function loadCheckoutScript(): Promise<void> {
  if (window.Razorpay) return Promise.resolve();
  if (scriptPromise) return scriptPromise;

  scriptPromise = new Promise<void>((resolve, reject) => {
    const script = document.createElement("script");
    script.src = CHECKOUT_SCRIPT;
    script.async = true;
    script.onload = () => resolve();
    script.onerror = () => {
      // Let a later attempt retry rather than caching the failure forever —
      // this is usually a transient network problem, not a permanent one.
      scriptPromise = null;
      reject(new Error("Could not load the payment window. Check your connection and try again."));
    };
    document.head.appendChild(script);
  });
  return scriptPromise;
}

const POLL_INTERVAL_MS = 2000;
const POLL_TIMEOUT_MS = 90_000;

/**
 * Polls our own record until the payment stops being pending.
 *
 * Ninety seconds is deliberately longer than a capture normally takes:
 * giving up early would show a payer a failure for a payment that is about
 * to succeed. Timing out returns `pending`, which the UI must present as
 * "we're still confirming", never as a failure.
 */
async function waitForSettlement(paymentId: string): Promise<CheckoutOutcome> {
  const deadline = Date.now() + POLL_TIMEOUT_MS;

  while (Date.now() < deadline) {
    await new Promise((r) => setTimeout(r, POLL_INTERVAL_MS));
    try {
      const res = await get<{ payment: { status: string; failureReason: string | null } }>(`/payments/${paymentId}`);
      if (res.payment.status === "completed") return { status: "completed" };
      if (res.payment.status === "failed") return { status: "failed", reason: res.payment.failureReason };
    } catch {
      // A blip while polling is not a payment failure — keep watching until
      // the deadline rather than reporting a false negative.
    }
  }
  return { status: "pending" };
}

/**
 * Opens Checkout and resolves once the outcome is known.
 *
 * Never rejects on a payment problem — a declined card is an outcome, not
 * an exception. It rejects only if Checkout itself cannot be opened.
 */
export async function payWithRazorpay(args: {
  handoff: CheckoutHandoff;
  description: string;
  prefill?: { name?: string; email?: string; contact?: string };
}): Promise<CheckoutOutcome> {
  await loadCheckoutScript();
  const Razorpay = window.Razorpay;
  if (!Razorpay) throw new Error("Could not load the payment window. Check your connection and try again.");

  return new Promise<CheckoutOutcome>((resolve) => {
    let settled = false;
    const finish = (outcome: CheckoutOutcome) => {
      if (settled) return;
      settled = true;
      resolve(outcome);
    };

    const rzp = new Razorpay({
      key: args.handoff.keyId,
      order_id: args.handoff.orderId,
      // Minor units, matching what the order was created with.
      amount: args.handoff.amount * 100,
      currency: args.handoff.currency,
      name: BRAND_NAME,
      description: args.description,
      prefill: args.prefill ?? {},
      handler: () => {
        // Payer finished. Now find out whether the money actually landed.
        void waitForSettlement(args.handoff.paymentId).then(finish);
      },
      modal: {
        ondismiss: () => finish({ status: "dismissed" }),
      },
    });

    rzp.open();
  });
}
