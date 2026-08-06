"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { ContactField, contactFilled, contactPayload, EMPTY_CONTACT, type ContactValue } from "@/components/ContactField";
import { FeeStep } from "@/components/FeeStep";
import { Steps } from "@/components/Steps";
import { useRegions, useSession } from "@/lib/session";

const REGION = "IN";
const LABELS = ["About you", "Annual fee"];

export default function RegisterSeekerPage() {
  const { isSignedIn, refresh } = useSession();
  const { seekerFee } = useRegions();
  const [step, setStep] = useState<1 | 2>(isSignedIn ? 2 : 1);

  const [name, setName] = useState("");
  const [contact, setContact] = useState<ContactValue>(EMPTY_CONTACT);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function continueStep1() {
    setError(null);
    setBusy(true);
    try {
      await api.signup({ password, displayName: name.trim(), role: "seeker", ...contactPayload(contact) });
      await refresh();
      setStep(2);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (step === 2) {
    return (
      <>
        <div className="phead">
          <span className="lab">Register &middot; partner seeker &middot; step 2 of 2</span>
          <h1>Last step &mdash; the annual registration fee</h1>
        </div>
        <Steps now={2} labels={LABELS} />
        <div className="grid g-side">
          <div className="panel">
            <div className="panel-b">
              <span className="lab">Annual registration fee</span>
              <FeeStep
                region={REGION}
                defaultAmount={seekerFee[REGION] ?? 250}
                buttonLabel="Pay & activate"
                noteText="No real payment gateway is connected yet — this records the payment for real and activates your account, without moving actual money."
                nextHref="/find-partner"
                nextLabel="Find a partner"
              />
            </div>
          </div>
          <div className="note note-k">
            <h4>Same tier as learners</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Both roles pay to use a discovery service rather than to run one.
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; partner seeker &middot; step 1 of 2</span>
        <h1>About you</h1>
        <p className="sub">
          You will not be listed anywhere &mdash; this only unlocks browsing and booking hosts. Adults 18+.
        </p>
      </div>
      <Steps now={1} labels={LABELS} />
      <div className="grid g-side">
        <div className="panel">
          <div className="panel-b" style={{ maxWidth: 560 }}>
            {error && (
              <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>
                {error}
              </p>
            )}
            <label className="field">
              <span className="lab">
                Name<span className="req">*</span>
              </span>
              <input value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <ContactField value={contact} onChange={setContact} />
            <label className="field">
              <span className="lab">
                Password<span className="req">*</span>
              </span>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} />
            </label>
            <button
              className="btn btn-p"
              disabled={busy || !name.trim() || !contactFilled(contact) || !password}
              onClick={continueStep1}
            >
              Continue &rarr;
            </button>
          </div>
        </div>
        <div className="note">
          <h4>You will not be listed</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            No seeker directory, same as learners.
          </p>
        </div>
      </div>
    </>
  );
}
