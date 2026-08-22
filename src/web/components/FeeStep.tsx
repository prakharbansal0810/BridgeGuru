"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type PaymentMethod } from "@/lib/api";
import { PAYMENT_METHOD_OPTIONS } from "@/lib/api";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

// The "pay & activate" annual-fee panel, reused by every registration
// wizard's final step (learner, seeker, instructor, host all render this
// exact shape — see register-*.html's renderStep2/renderDoneStep).
//
// Since ADR-003 this may take real money: when the region routes to the
// real gateway the fee goes through Razorpay Checkout, and the account is
// only reported active once a signature-verified capture confirms it.
// Regions the gateway isn't scoped to keep the simulated behaviour, which
// is what the `noteText` prop still describes.

export function FeeStep({
  region,
  defaultAmount,
  buttonLabel,
  noteText,
  nextHref,
  nextLabel,
}: {
  region: string;
  defaultAmount: number;
  buttonLabel: string;
  noteText: string;
  nextHref: string;
  nextLabel: string;
}) {
  const { regions } = useRegions();
  const [amount, setAmount] = useState(defaultAmount);
  const [method, setMethod] = useState<PaymentMethod>("Card");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [paid, setPaid] = useState<{ amount: number; method: PaymentMethod } | null>(null);
  // Transient "Checkout is open / confirming" status, distinct from `error`.
  const [pending, setPending] = useState<string | null>(null);
  const paymentsLive = regions[region]?.paymentsLive ?? false;

  async function pay() {
    setError(null);
    setBusy(true);
    try {
      const { checkout } = await api.payRegistrationFee(amount, region);

      // Settled server-side (simulated provider) — unchanged behaviour.
      if (!checkout) {
        setPaid({ amount, method });
        return;
      }

      setPending("Opening the payment window…");
      const { payWithRazorpay } = await import("@/lib/checkout");
      const outcome = await payWithRazorpay({ handoff: checkout, description: `${BRAND_NAME} annual registration fee` });

      if (outcome.status === "completed") {
        setPaid({ amount, method });
      } else if (outcome.status === "failed") {
        setError(outcome.reason ?? "The payment did not go through. You have not been charged.");
      } else if (outcome.status === "dismissed") {
        setError("Payment window closed — your account isn't active yet. You can try again whenever you're ready.");
      } else {
        // Neither confirmed nor failed yet. Never claim the account is
        // active on a payment we haven't seen clear.
        setError(
          "Your payment is still being confirmed by the bank. Refresh this page in a moment — and don't pay again."
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  if (paid) {
    return (
      <>
        <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginTop: "var(--s2)" }}>
          <h4>Paid</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            {money(regions, region, paid.amount)} via {paid.method}. Your account is active.
          </p>
        </div>
        <Link className="btn btn-p" style={{ marginTop: "var(--s3)", display: "inline-block" }} href={nextHref}>
          {nextLabel} &rarr;
        </Link>
      </>
    );
  }

  return (
    <>
      <label className="field" style={{ marginTop: "var(--s2)" }}>
        <span className="lab">
          Amount ({regions[region]?.sym ?? region})<span className="req">*</span>
        </span>
        <input type="number" min={1} value={amount} onChange={(e) => setAmount(+e.target.value)} />
      </label>
      <label className="field">
        <span className="lab">
          Payment method<span className="req">*</span>
        </span>
        <select value={method} onChange={(e) => setMethod(e.target.value as PaymentMethod)}>
          {PAYMENT_METHOD_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      {error && (
        <p className="small" style={{ color: "var(--warn)", margin: "var(--s2) 0" }}>
          {error}
        </p>
      )}
      {pending && (
        <p className="small muted" style={{ margin: "var(--s2) 0" }}>
          {pending}
        </p>
      )}
      <button className="btn btn-p" style={{ marginTop: "var(--s2)" }} disabled={busy} onClick={pay}>
        {buttonLabel} &rarr;
      </button>
      <p className="small muted" style={{ marginTop: "var(--s3)" }}>
        {paymentsLive
          ? "Payment is taken securely by Razorpay. Your account activates once the payment clears."
          : noteText}
      </p>
    </>
  );
}
