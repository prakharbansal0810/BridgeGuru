"use client";

import Link from "next/link";
import { RoleTile } from "@/components/RoleTile";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";

const BASE_REGION = "IN";

export default function RegisterPartnerPicker() {
  const { regions, providerFee, seekerFee } = useRegions();

  return (
    <div className="lx-pick is-pair">
      <div className="lx-pick-head">
        <h1>Find a partner or be one?</h1>
        <p><Link href="/register">Choose again</Link></p>
      </div>
      <div className="lx-pick-grid">
        <RoleTile href="/register/seeker" suit="S" title="Find one" line="Book a host" fee={`${money(regions, BASE_REGION, seekerFee[BASE_REGION] ?? 0)} a year`} />
        <RoleTile href="/register/host" suit="D" title="Be one" line="Host sessions for a fee" fee={`${money(regions, BASE_REGION, providerFee[BASE_REGION] ?? 0)} a year`} />
      </div>
    </div>
  );
}
