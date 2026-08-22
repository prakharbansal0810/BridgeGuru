"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { MessageButton } from "@/components/MessageButton";
import { Ribbon } from "@/components/Ribbon";
import { VerifyNotice } from "@/components/VerifyNotice";
import { api, PAYMENT_METHOD_OPTIONS, type PaymentMethod, type PublicHost } from "@/lib/api";
import { PAYMENT_HOLD_MINUTES } from "@/lib/api/types";
import { fmtDate, fmtHour, LEVEL, money } from "@/lib/format";
import { useRegions, useSession } from "@/lib/session";
import { localOffsetHours, slotFitsViewer } from "@/lib/timezoneFit";

const REGION = "IN";

function modeName(m: string): string {
  return m === "inperson" ? "in-person" : "online";
}

export default function HostProfilePage() {
  return (
    <Suspense>
      <HostProfileInner />
    </Suspense>
  );
}

function HostProfileInner() {
  const searchParams = useSearchParams();
  const { isSignedIn, hasRole, user } = useSession();
  const { regions } = useRegions();
  // "My profile" in the nav links here with no ?id= — falls back to the
  // signed-in host's own profile in that case.
  const id = searchParams.get("id") || (hasRole("host") ? user?.id : null) || null;

  const [host, setHost] = useState<PublicHost | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [chosenSlot, setChosenSlot] = useState<number | null>(null);
  // See find-instructor/page.tsx's matching comment — client-only, so it
  // starts null to avoid a hydration mismatch against the server render.
  const [viewerOffset, setViewerOffset] = useState<number | null>(null);

  useEffect(() => {
    if (!id) return;
    api.getHost(id).then(setHost, setError);
  }, [id]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewerOffset(localOffsetHours());
  }, []);

  if (!id) return <ErrorPanel error={new Error("No host specified.")} />;
  if (error) return <ErrorPanel error={error} />;
  if (!host) return <p className="small dim">Loading&hellip;</p>;

  const rate = host.rates.find((r) => r.region === REGION);

  return (
    <>
      <div className="phead">
        <span className="lab">Host</span>
        <h1>
          {host.name} <Ribbon verificationStatus={host.verificationStatus} credential={host.credential} />
        </h1>
        <p className="sub">
          {host.city}, {regions[host.country]?.name ?? host.country} &middot; {host.modes.map(modeName).join(", ")}{" "}
          &middot; {LEVEL[host.standard] || host.standard}
        </p>
        {host.alsoInstructor && (
          <p className="sub" style={{ marginTop: "var(--s2)" }}>
            <Link href={`/instructor-profile?id=${encodeURIComponent(id)}`}>Also teaches as an instructor &rarr;</Link>
          </p>
        )}
      </div>
      <div className="grid g-side">
        <div className="stack">
          <div className="panel">
            <div className="panel-b">
              <p>{host.bio}</p>
              <p className="small dim" style={{ marginTop: "var(--s3)" }}>
                Bidding system: {host.system || "—"}
              </p>
              <p className="small dim" style={{ marginTop: "var(--s2)" }}>
                Published {fmtDate(host.scheduleFrom)} &ndash; {fmtDate(host.scheduleTo)}.
              </p>
              {host.accomplishments.length > 0 && (
                <>
                  <span className="lab" style={{ display: "block", marginTop: "var(--s3)", marginBottom: "var(--s2)" }}>
                    Accomplishments &amp; experience
                  </span>
                  <ul style={{ margin: 0, paddingLeft: "1.2em" }}>
                    {host.accomplishments.map((a, i) => (
                      <li key={i} className="small">
                        {a}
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
              {host.slots.map((s, i) => {
                const vac = Math.max(0, s.cap - s.enrolled);
                const providerOffset = regions[host.country]?.tz ?? 0;
                const fits = viewerOffset !== null && slotFitsViewer(s.start, providerOffset, viewerOffset);
                return (
                  <label
                    className="chk"
                    style={{ display: "flex", justifyContent: "space-between", padding: "8px 0", borderBottom: "1px solid var(--rule)" }}
                    key={i}
                  >
                    <span>
                      <input
                        type="radio"
                        name="hostSlot"
                        disabled={vac <= 0}
                        checked={chosenSlot === i}
                        onChange={() => setChosenSlot(i)}
                      />{" "}
                      {s.day} {fmtHour(s.start)}&ndash;{fmtHour(s.end)}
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
                hostId={id}
                rateLabel={rate ? money(regions, REGION, rate.fee) : "—"}
                rateOffered={!!rate}
                defaultAmount={rate ? rate.fee : 0}
                regionSym={regions[REGION]?.sym ?? REGION}
                chosenSlot={chosenSlot}
              />
              {user?.id !== id && (
                <MessageButton
                  recipientId={id}
                  recipientName={host.name}
                  meetingLocations={host.modes.includes("inperson") ? [host.city] : []}
                />
              )}
            </>
          ) : (
            <div className="note">
              <h4>Sign in to book</h4>
              <p className="small" style={{ marginTop: "var(--s2)" }}>
                <Link href="/auth">Sign in</Link> or <Link href="/register/seeker">register as a seeker</Link> first.
              </p>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function BookingPanel({
  hostId,
  rateLabel,
  rateOffered,
  defaultAmount,
  regionSym,
  chosenSlot,
}: {
  hostId: string;
  rateLabel: string;
  rateOffered: boolean;
  defaultAmount: number;
  regionSym: string;
  chosenSlot: number | null;
}) {
  const { isVerified } = useSession();
  const { regions } = useRegions();
  // See the instructor booking panel's matching comment.
  const paymentsLive = regions[REGION]?.paymentsLive ?? false;
  const [totalSessions, setTotalSessions] = useState(8);
  const [amount, setAmount] = useState(defaultAmount);
  const [method, setMethod] = useState<PaymentMethod>("Card");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  // Transient "Checkout is open / confirming" status, distinct from `error`.
  const [pending, setPending] = useState<string | null>(null);
  // Payment neither succeeded nor failed within the watch window.
  const [pendingNotice, setPendingNotice] = useState(false);

  async function book() {
    setError(null);
    if (chosenSlot === null) {
      setError("Pick a slot.");
      return;
    }
    setBusy(true);
    try {
      const { checkout } = await api.bookHost(hostId, {
        slotIndex: chosenSlot,
        totalSessions,
        paymentMethod: method,
        amount,
        region: REGION,
      });

      // Mirrors the instructor booking panel exactly — see its comments and
      // ADR-003. No handoff means the charge already settled server-side.
      if (!checkout) {
        setDone(true);
        return;
      }

      setPending("Opening the payment window…");
      const { payWithRazorpay } = await import("@/lib/checkout");
      const outcome = await payWithRazorpay({ handoff: checkout, description: "Table booking" });

      if (outcome.status === "completed") {
        setDone(true);
      } else if (outcome.status === "failed") {
        setError(outcome.reason ?? "The payment did not go through. You have not been charged for this booking.");
      } else if (outcome.status === "dismissed") {
        setError(
          `Payment window closed, so this booking isn't confirmed yet. Your slot is held for ${PAYMENT_HOLD_MINUTES} minutes — pay within that time or it goes back on sale.`
        );
      } else {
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
              usually takes a moment — check your <Link href="/seeker-dashboard">seeker dashboard</Link> shortly, and
              don&apos;t pay again.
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
              See it on your <Link href="/seeker-dashboard">seeker dashboard</Link>.
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="panel">
      <div className="panel-b">
        <span className="lab">Book this partner</span>
        <div className="metric" style={{ marginTop: "var(--s2)" }}>
          <span className="v">{rateLabel}</span>
          <span className="k lab">{rateOffered ? `/session in ${REGION}` : "not offered here"}</span>
        </div>
        {!isVerified && <VerifyNotice action="book a session" />}
        <label className="field" style={{ marginTop: "var(--s2)" }}>
          <span className="lab">Number of sessions</span>
          <input type="number" min={1} value={totalSessions} onChange={(e) => setTotalSessions(+e.target.value)} />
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
          disabled={busy || !isVerified}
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
