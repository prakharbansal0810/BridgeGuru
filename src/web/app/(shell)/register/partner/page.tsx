"use client";

import Link from "next/link";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

// Ported from src/frontend/screens/register-partner.html.
const BASE_REGION = "IN";

export default function RegisterPartnerPicker() {
  const { regions, providerFee, seekerFee } = useRegions();
  const regionName = regions[BASE_REGION]?.name ?? BASE_REGION;

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; partner &middot; step 2</span>
        <h1>Find a partner, or be one?</h1>
        <p className="sub">
          Both are paid, annual registrations &mdash; the fee differs because a host is running a paid service and a
          seeker is paying to use it. Fees shown for {regionName}.
        </p>
      </div>
      <div className="grid g-2" style={{ maxWidth: 820 }}>
        <Link className="pick" href="/register/seeker">
          <span className="lab">Seeker &middot; {money(regions, BASE_REGION, seekerFee[BASE_REGION] ?? 0)}/yr</span>
          <h3 style={{ marginTop: "var(--s2)" }}>I want to find a partner</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            Browse hosts, pick a real open slot, book it. You are not listed publicly.
          </p>
        </Link>
        <Link className="pick" href="/register/host">
          <span className="lab">Host &middot; {money(regions, BASE_REGION, providerFee[BASE_REGION] ?? 0)}/yr</span>
          <h3 style={{ marginTop: "var(--s2)" }}>I&rsquo;ll partner with others, for a fee</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            Publish a real schedule and a per-session fee. {BRAND_NAME} takes 10%, same as instructors.
          </p>
        </Link>
      </div>
    </>
  );
}
