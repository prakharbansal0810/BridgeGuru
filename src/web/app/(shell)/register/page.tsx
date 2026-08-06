"use client";

import Link from "next/link";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";

// Ported from src/frontend/screens/register.html. Fees are shown for a
// fixed base region ("IN") — matches the legacy behavior; per-region fee
// selection at this step is deferred (task #23, registration wizard parity).
const BASE_REGION = "IN";

export default function RegisterPicker() {
  const { regions, providerFee, seekerFee } = useRegions();
  const regionName = regions[BASE_REGION]?.name ?? BASE_REGION;
  const seekerFeeLabel = `${money(regions, BASE_REGION, seekerFee[BASE_REGION] ?? 0)}/yr`;
  const providerFeeLabel = `${money(regions, BASE_REGION, providerFee[BASE_REGION] ?? 0)}/yr`;

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; step 1</span>
        <h1>Which of these is you?</h1>
        <p className="sub">
          Fees shown for {regionName} &mdash; your own region&rsquo;s fee is confirmed at the next step.
        </p>
      </div>
      <div className="grid g-2" style={{ maxWidth: 820 }}>
        <Link className="pick" href="/register/learner">
          <span className="lab">Learner &middot; {seekerFeeLabel}</span>
          <h3 style={{ marginTop: "var(--s2)" }}>I want to learn Bridge</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            You will not appear in any directory.
          </p>
        </Link>
        <Link className="pick" href="/register/learner?guardian=1">
          <span className="lab">Guardian &middot; {seekerFeeLabel}</span>
          <h3 style={{ marginTop: "var(--s2)" }}>I&rsquo;m registering for my child</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            You hold the account; your child gets their own username + PIN to sign in.
          </p>
        </Link>
        <Link className="pick" href="/register/instructor">
          <span className="lab">Instructor &middot; {providerFeeLabel}</span>
          <h3 style={{ marginTop: "var(--s2)" }}>I want to teach</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            Publish a real schedule, get verified, get booked.
          </p>
        </Link>
        <Link className="pick" href="/register/partner">
          <span className="lab">
            Partner &middot; {seekerFeeLabel}&ndash;{providerFeeLabel}
          </span>
          <h3 style={{ marginTop: "var(--s2)" }}>I&rsquo;m looking for a partner</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            Find one, or publish a schedule and be found. Adults 18+.
          </p>
        </Link>
      </div>
    </>
  );
}
