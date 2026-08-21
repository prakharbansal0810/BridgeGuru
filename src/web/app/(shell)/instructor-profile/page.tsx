"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { MessageButton } from "@/components/MessageButton";
import { Ribbon } from "@/components/Ribbon";
import { VerifyNotice } from "@/components/VerifyNotice";
import { api, PAYMENT_METHOD_OPTIONS, type PaymentMethod, type PublicInstructor, type Slot } from "@/lib/api";
import { PAYMENT_HOLD_MINUTES } from "@/lib/api/types";
import { fmtDate, fmtHour, money } from "@/lib/format";
import { useRegions, useSession } from "@/lib/session";
import { localOffsetHours, slotFitsViewer } from "@/lib/timezoneFit";

const REGION = "IN";

function modeName(m: string): string {
  return m === "inperson" ? "in-person" : "online";
}

export default function InstructorProfilePage() {
  return (
    <Suspense>
      <InstructorProfileInner />
    </Suspense>
  );
}

function InstructorProfileInner() {
  const searchParams = useSearchParams();
  const { isSignedIn, hasRole, user } = useSession();
  const { regions } = useRegions();
  // "My profile" in the nav links here with no ?id= — falls back to the
  // signed-in instructor's own profile in that case.
  const id = searchParams.get("id") || (hasRole("instructor") ? user?.id : null) || null;

  const [instructor, setInstructor] = useState<PublicInstructor | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [chosenSlots, setChosenSlots] = useState<number[]>([]);
  // See find-instructor/page.tsx's matching comment — client-only, so it
  // starts null to avoid a hydration mismatch against the server render.
  const [viewerOffset, setViewerOffset] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getInstructor(id).then(setInstructor, setError);
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewerOffset(localOffsetHours());
  }, []);

  if (!id) return <ErrorPanel error={new Error("No instructor specified.")} />;
  if (error) return <ErrorPanel error={error} />;
  if (!instructor) return <p className="small dim">Loading&hellip;</p>;

  const rate = instructor.rates.find((r) => r.region === REGION);
  const defaultAmount = rate ? rate.one || rate.grp : 0;

  function toggleSlot(i: number) {
    setChosenSlots((prev) => (prev.includes(i) ? prev.filter((x) => x !== i) : [...prev, i]));
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Instructor</span>
        <h1>
          {instructor.name} <Ribbon verificationStatus={instructor.verificationStatus} credential={instructor.credential} />
        </h1>
        <p className="sub">
          {instructor.city}, {regions[instructor.country]?.name ?? instructor.country} &middot; {instructor.languages}{" "}
          &middot; {instructor.years || 0} years teaching &middot; {instructor.modes.map(modeName).join(", ")}
        </p>
        {instructor.alsoHost && (
          <p className="sub" style={{ marginTop: "var(--s2)" }}>
            <Link href={`/host-profile?id=${encodeURIComponent(id)}`}>
              Also plays as a partner host &rarr;
            </Link>
          </p>
        )}
      </div>
      <div className="grid g-side">
        <div className="stack">
          <div className="panel">
            <div className="panel-b">
              <p>{instructor.bio}</p>
              <p className="small dim" style={{ marginTop: "var(--s3)" }}>
                Published {fmtDate(instructor.scheduleFrom)} &ndash; {fmtDate(instructor.scheduleTo)}.
              </p>
              {instructor.accomplishments.length > 0 && (
                <>
                  <span className="lab" style={{ display: "block", marginTop: "var(--s3)", marginBottom: "var(--s2)" }}>
                    Accomplishments &amp; experience
                  </span>
                  <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
                    {instructor.accomplishments.map((a, i) => (
                      <li key={i} className="small">
                        {a}
                      </li>
                    ))}
                  </ul>
                </>
              )}
              {instructor.modes.includes("inperson") && instructor.offlineLocations.length > 0 && (
                <>
                  <span className="lab" style={{ display: "block", marginTop: "var(--s3)", marginBottom: "var(--s2)" }}>
                    In-person locations
                  </span>
                  <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
                    {instructor.offlineLocations.map((loc, i) => (
                      <li key={i} className="small">
                        {loc}
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </div>
          </div>
          <div className="panel">
            <div className="panel-b">
              <span className="lab" style={{ display: "block", marginBottom: "var(--s3)" }}>
                Weekly schedule
              </span>
              {instructor.slots.map((s, i) => {
                const vac = Math.max(0, s.cap - s.enrolled);
                const providerOffset = regions[instructor.country]?.tz ?? 0;
                const fits = viewerOffset !== null && slotFitsViewer(s.start, providerOffset, viewerOffset);
                return (
                  <label
                    className="chk"
                    style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--rule)" }}
                    key={i}
                  >
                    <span>
                      <input
                        type="checkbox"
                        disabled={vac <= 0}
                        checked={chosenSlots.includes(i)}
                        onChange={() => toggleSlot(i)}
                      />{" "}
                      {s.day} {fmtHour(s.start)}&ndash;{fmtHour(s.end)} &middot; {s.fmt === "1to1" ? "1:1" : "group"}
                      {fits && (
                        <>
                          {" "}
                          <span className="badge badge-g">Fits your schedule</span>
                        </>
                      )}
                    </span>
                    <span className={`small ${vac <= 0 ? "dim" : ""}`}>{vac > 0 ? `${vac} open` : "full"}</span>
                  </label>
                );
              })}
            </div>
          </div>
        </div>
        <div className="stack">
          {isSignedIn ? (
            <>
              <BookingPanel
                instructorId={id}
                rateLabel={rate ? money(regions, REGION, rate.one || rate.grp) : "—"}
                rateOffered={!!rate}
                defaultAmount={defaultAmount}
                regionSym={regions[REGION]?.sym ?? REGION}
                slots={instructor.slots}
                chosenSlots={chosenSlots}
              />
              {user?.id !== id && (
                <MessageButton
                  recipientId={id}
                  recipientName={instructor.name}
                  meetingLocations={instructor.modes.includes("inperson") ? instructor.offlineLocations : []}
                />
              )}
            </>
          ) : (
            <div className="note">
              <h4>Sign in to book</h4>
              <p className="small" style={{ marginTop: "var(--s2)" }}>
                <Link href="/auth">Sign in</Link> or <Link href="/register/learner">register as a learner</Link> first.
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function BookingPanel({
  instructorId,
  rateLabel,
  rateOffered,
  defaultAmount,
  regionSym,
  slots,
  chosenSlots,
}: {
  instructorId: string;
  rateLabel: string;
  rateOffered: boolean;
  defaultAmount: number;
  regionSym: string;
  slots: Slot[];
  chosenSlots: number[];
}) {
  const { isVerified } = useSession();
  const { regions } = useRegions();
  // Whether this booking will move real money — decided server-side and
  // reported per region, since it depends on deployment config as well as
  // the region's currency (ADR-003).
  const paymentsLive = regions[REGION]?.paymentsLive ?? false;
  const [term, setTerm] = useState(1);
  const [autoRenew, setAutoRenew] = useState(false);
  const [amount, setAmount] = useState(defaultAmount);
  const [method, setMethod] = useState<PaymentMethod>("Card");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Live report from the field: a student picked slot(s) and paid without
  // ever actively registering which format (1:1 vs group) they were
  // booking — the format was only ever a small inline label next to the
  // slot checkbox above. This makes it a distinct, required decision
  // instead of something easy to click past. Resets whenever the slot
  // selection changes, so confirming once doesn't cover a later re-pick.
  const [formatConfirmed, setFormatConfirmed] = useState(false);
  // Transient status shown while Checkout is open / the capture is being
  // confirmed — distinct from `error`, which means the attempt is over.
  const [pending, setPending] = useState<string | null>(null);
  // Set when a payment neither succeeded nor failed within the watch
  // window; the booking may still confirm on its own.
  const [pendingNotice, setPendingNotice] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setFormatConfirmed(false);
  }, [chosenSlots]);

  const chosenSlotDetails = chosenSlots.map((i) => slots[i]).filter((s): s is Slot => !!s);
  const formats = [...new Set(chosenSlotDetails.map((s) => s.fmt ?? "group"))];

  async function book() {
    setError(null);
    if (!chosenSlots.length) {
      setError("Pick at least one slot.");
      return;
    }
    if (!formatConfirmed) {
      setError("Confirm the class format below before paying.");
      return;
    }
    setBusy(true);
    try {
      const { checkout } = await api.bookInstructor(instructorId, {
        slotIndices: chosenSlots,
        termMonths: term,
        paymentMethod: method,
        amount,
        autoRenew,
        region: REGION,
      });

      // No checkout handoff → the charge already settled server-side (mock
      // provider, or a region the real gateway isn't scoped to). Behaves
      // exactly as this flow did before ADR-003.
      if (!checkout) {
        setDone(true);
        return;
      }

      // Real gateway: the seat is reserved and the booking is pending until
      // a verified webhook confirms the capture. Nothing below may claim
      // the booking succeeded on the strength of Checkout's own callback.
      setPending("Opening the payment window…");
      const { payWithRazorpay } = await import("@/lib/checkout");
      const outcome = await payWithRazorpay({
        handoff: checkout,
        description: `${term}-month term with your instructor`,
      });

      if (outcome.status === "completed") {
        setDone(true);
      } else if (outcome.status === "failed") {
        setError(outcome.reason ?? "The payment did not go through. You have not been charged for this booking.");
      } else if (outcome.status === "dismissed") {
        setError(
          `Payment window closed, so this booking isn't confirmed yet. Your slot is held for ${PAYMENT_HOLD_MINUTES} minutes — pay within that time or it goes back on sale.`
        );
      } else {
        // Still pending after we stopped watching. Explicitly NOT an error:
        // the money may well have gone through and the webhook is simply
        // taking its time. Telling someone a payment failed when it didn't
        // is worse than telling them to check back.
        setPendingNotice(true);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
      setPending(null);
    }
  }

  if (pendingNotice) {
    return (
      <div className="panel">
        <div className="panel-b">
          <div className="note" style={{ marginTop: "var(--s2)" }}>
            <h4>Confirming your payment</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Your payment went through but we&apos;re still waiting for the bank to confirm it. Your slot is held. This
              usually takes a moment — check your{" "}
              <Link href="/learner-dashboard">learner dashboard</Link> shortly, and don&apos;t pay again.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (done) {
    return (
      <div className="panel">
        <div className="panel-b">
          <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginTop: "var(--s2)" }}>
            <h4>Paid &amp; booked</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              See your schedule on the <Link href="/learner-dashboard">learner dashboard</Link>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-b">
        <span className="lab">Book this instructor</span>
        <div className="metric" style={{ marginTop: "var(--s2)" }}>
          <span className="v">{rateLabel}</span>
          <span className="k lab">{rateOffered ? `/hr in ${REGION}` : "not offered here"}</span>
        </div>
        {!isVerified && <VerifyNotice action="book a class" />}
        <p className="small dim" style={{ margin: "var(--s2) 0" }}>
          Tick one or more slots above, then:
        </p>
        <label className="field">
          <span className="lab">Term</span>
          <select value={term} onChange={(e) => setTerm(+e.target.value)}>
            <option value={1}>1 month</option>
            <option value={2}>2 months</option>
            <option value={3}>3 months</option>
          </select>
        </label>
        <label className="chk" style={{ margin: "var(--s2) 0" }}>
          <input type="checkbox" checked={autoRenew} onChange={(e) => setAutoRenew(e.target.checked)} /> Auto-renew monthly
        </label>
        <label className="field">
          <span className="lab">
            Amount to pay ({regionSym})<span className="req">*</span>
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
        {chosenSlotDetails.length > 0 && (
          <div className="note" style={{ margin: "var(--s2) 0" }}>
            <h4>You&rsquo;re about to book</h4>
            <ul style={{ margin: "var(--s2) 0 0", paddingLeft: "1.2em" }}>
              {chosenSlotDetails.map((s, i) => (
                <li key={i} className="small" style={{ marginBottom: 4 }}>
                  {s.day} {fmtHour(s.start)}&ndash;{fmtHour(s.end)} &middot;{" "}
                  <span className={`badge ${s.fmt === "1to1" ? "badge-w" : "badge-g"}`}>
                    {s.fmt === "1to1" ? "1:1 private" : "Group class"}
                  </span>
                </li>
              ))}
            </ul>
            <label className="chk" style={{ marginTop: "var(--s3)" }}>
              <input type="checkbox" checked={formatConfirmed} onChange={(e) => setFormatConfirmed(e.target.checked)} />
              I confirm I want to book the {formats.length > 1 ? "class formats" : formats[0] === "1to1" ? "1:1 private class" : "group class"}{" "}
              shown above
            </label>
          </div>
        )}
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
        <button
          className="btn btn-p"
          style={{ width: "100%", marginTop: "var(--s2)" }}
          disabled={busy || !chosenSlots.length || !formatConfirmed || !isVerified}
          onClick={book}
        >
          Pay &amp; book &rarr;
        </button>
        <p className="small muted" style={{ marginTop: "var(--s2)" }}>
          {paymentsLive
            ? `Payment is taken securely by Razorpay. Your slot is held for ${PAYMENT_HOLD_MINUTES} minutes while you pay, and the booking is only confirmed once the payment clears.`
            : "Payments aren't live for this region yet — this records the payment and books the slot without moving actual money."}
        </p>
      </div>
    </div>
  );
}
