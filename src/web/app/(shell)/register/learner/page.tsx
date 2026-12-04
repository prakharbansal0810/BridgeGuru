"use client";

import Link from "next/link";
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
      <div className="lx-form">
        <div className="lx-sheet is-wide">
          <Steps now={2} labels={["About you", "Annual fee"]} />
          <h1>Last step: the annual fee</h1>
          {child && (
            <div className="lx-sheet-ok">
              <h4>Child account ready</h4>
              <p>Username <b className="mono">{child.username}</b>, PIN <b className="mono">{child.pin}</b></p>
              <p className="small">Save these now. The PIN is shown once. Your child logs in with them on <a href="/auth">the log in page</a>.</p>
            </div>
          )}
          <FeeStep
            region={REGION}
            defaultAmount={seekerFee[REGION] ?? 250}
            buttonLabel="Pay and activate"
            noteText="Payments are not live for this region yet. This records the fee and activates your account without moving money."
            nextHref="/find-instructor"
            nextLabel="Find an instructor"
          />
        </div>
      </div>
    );
  }

  return (
    <div className="lx-form">
      <div className="lx-sheet is-wide">
        <Steps now={1} labels={["About you", "Annual fee"]} />
        <h1>{isGuardian ? "About you, the guardian" : "About you"}</h1>
        {isGuardian && <p className="lx-sheet-note">Your child gets their own username and PIN once this is done.</p>}
        {error && <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>{error}</p>}
        <label className="field">
          <span className="lab">Your name</span>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Full name" />
        </label>
        <ContactField value={contact} onChange={setContact} />
        <label className="field">
          <span className="lab">Password</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" />
        </label>
        {isGuardian && (
          <label className="field">
            <span className="lab">Child&rsquo;s name</span>
            <input value={childName} onChange={(e) => setChildName(e.target.value)} placeholder="Child’s full name" />
          </label>
        )}
        <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={continueStep1}>
          Continue
        </button>
        <p className="lx-sheet-foot">
          Have an account? <Link href="/auth">Log in</Link>
        </p>
      </div>
    </div>
  );
}
