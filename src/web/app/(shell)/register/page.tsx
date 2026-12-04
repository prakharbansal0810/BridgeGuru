"use client";

import Link from "next/link";
import { RoleTile } from "@/components/RoleTile";
import { money } from "@/lib/format";
import { useRegions } from "@/lib/session";

// Fees are shown for a fixed base region (IN); a person's own region fee is
// confirmed at the next step.
const BASE_REGION = "IN";

export default function RegisterPicker() {
  const { regions, providerFee, seekerFee } = useRegions();
  const seekerFeeLabel = `${money(regions, BASE_REGION, seekerFee[BASE_REGION] ?? 0)} a year`;
  const providerFeeLabel = `${money(regions, BASE_REGION, providerFee[BASE_REGION] ?? 0)} a year`;

  return (
    <div className="lx-pick">
      <div className="lx-pick-head">
        <h1>Who is joining?</h1>
        <p>Have an account? <Link href="/auth">Log in</Link></p>
      </div>
      <div className="lx-pick-grid">
        <RoleTile href="/register/learner" suit="C" title="Learn" line="For me" fee={seekerFeeLabel} />
        <RoleTile href="/register/learner?guardian=1" suit="H" title="My child" line="I will hold the account" fee={seekerFeeLabel} />
        <RoleTile href="/register/instructor" suit="D" title="Teach" line="Run my classes" fee={providerFeeLabel} />
        <RoleTile href="/register/partner" suit="S" title="Partner" line="Play with others" fee={`From ${seekerFeeLabel}`} />
      </div>
    </div>
  );
}
