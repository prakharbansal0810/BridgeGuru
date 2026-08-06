"use client";

import { useSearchParams } from "next/navigation";
import { Suspense, useState } from "react";
import { api, type ChildAccount } from "@/lib/api";
import { ContactField, contactFilled, contactPayload, EMPTY_CONTACT, type ContactValue } from "@/components/ContactField";
import { FeeStep } from "@/components/FeeStep";
import { Steps } from "@/components/Steps";
import { useRegions, useSession } from "@/lib/session";

const REGION = "IN";

export default function RegisterLearnerPage() {
  return (
    <Suspense>
      <RegisterLearnerInner />
    </Suspense>
  );
}

function RegisterLearnerInner() {
  const isGuardian = useSearchParams().get("guardian") === "1";
  const { refresh } = useSession();
  const { seekerFee } = useRegions();
  const [step, setStep] = useState<1 | 2>(1);
  const [child, setChild] = useState<ChildAccount | null>(null);

  const [name, setName] = useState("");
  const [contact, setContact] = useState<ContactValue>(EMPTY_CONTACT);
  const [password, setPassword] = useState("");
  const [childName, setChildName] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function continueStep1() {
    setError(null);
    if (!name.trim() || !contactFilled(contact) || !password || (isGuardian && !childName.trim())) {
      setError("Please fill in every field.");
      return;
    }
    setBusy(true);
    try {
      await api.signup({ password, displayName: name.trim(), role: "learner", ...contactPayload(contact) });
      await refresh();
      const createdChild = isGuardian ? await api.createChild(childName.trim()) : null;
      setChild(createdChild);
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
          <span className="lab">Register &middot; step 2 of 2</span>
          <h1>Last step &mdash; the annual registration fee</h1>
        </div>
        <Steps now={2} labels={["About you", "Annual fee"]} />
        <div className="grid g-side">
          <div className="panel">
            <div className="panel-b">
              {child && (
                <div
                  className="note"
                  style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginBottom: "var(--s4)" }}
                >
                  <h4>Child account created</h4>
                  <p className="small" style={{ marginTop: "var(--s2)" }}>
                    Username: <b className="mono">{child.username}</b> &middot; PIN: <b className="mono">{child.pin}</b>
                  </p>
                  <p className="small" style={{ marginTop: "var(--s2)" }}>
                    Save these now &mdash; the PIN is only ever shown this once. Your child signs in with these on{" "}
                    <a href="/auth">the sign-in page</a>.
                  </p>
                </div>
              )}
              <span className="lab">Annual registration fee</span>
              <FeeStep
                region={REGION}
                defaultAmount={seekerFee[REGION] ?? 250}
                buttonLabel="Pay & activate"
                noteText="No real payment gateway is connected yet — this records the payment for real and activates your account, without moving actual money (see the backend README's Scope section)."
                nextHref="/find-instructor"
                nextLabel="Find an instructor"
              />
            </div>
          </div>
          <div className="note note-k">
            <h4>What&rsquo;s next</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Browse instructors, book a real open slot, then check your <a href="/learner-dashboard">dashboard</a>{" "}
              for the class link.
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; {isGuardian ? "guardian" : "learner"} &middot; step 1 of 2</span>
        <h1>{isGuardian ? "About you (the guardian)" : "About you"}</h1>
        {isGuardian && (
          <p className="sub">
            You hold this account and pay the fee. Your child gets a separate username + PIN once this step is done.
          </p>
        )}
      </div>
      <Steps now={1} labels={["About you", "Annual fee"]} />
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
                Your name<span className="req">*</span>
              </span>
              <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
            </label>
            <ContactField value={contact} onChange={setContact} />
            <label className="field">
              <span className="lab">
                Password<span className="req">*</span>
              </span>
              <input
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="At least 8 characters"
              />
            </label>
            {isGuardian && (
              <label className="field">
                <span className="lab">
                  Child&rsquo;s name<span className="req">*</span>
                </span>
                <input value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="Child’s full name" />
              </label>
            )}
            <button className="btn btn-p" disabled={busy} onClick={continueStep1}>
              Continue &rarr;
            </button>
          </div>
        </div>
        <div className="note">
          <h4>You will not be listed</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Only instructors and hosts appear in a directory.
          </p>
        </div>
      </div>
    </>
  );
}
