"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type PaymentMethod } from "@/lib/api";
import { PAYMENT_METHOD_OPTIONS } from "@/lib/api";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";

// The "pay & activate" annual-fee panel, reused by every registration
// wizard's final step (learner, seeker, instructor, host all render this
// exact shape — see register-*.html's renderStep2/renderDoneStep). Payment
// is simulated (see src/backend/src/modules/payments) but the fee amount
// and payment record are real.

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

  async function pay() {
    setError(null);
    setBusy(true);
    try {
      await api.payRegistrationFee(amount, region);
      setPaid({ amount, method });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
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
      <button className="btn btn-p" style={{ marginTop: "var(--s2)" }} disabled={busy} onClick={pay}>
        {buttonLabel} &rarr;
      </button>
      <p className="small muted" style={{ marginTop: "var(--s3)" }}>
        {noteText}
      </p>
    </>
  );
}
