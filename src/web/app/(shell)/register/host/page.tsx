"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type HostDraft, type HostRate } from "@/lib/api";
import { AccomplishmentListBuilder } from "@/components/AccomplishmentListBuilder";
import { ContactField, contactPayload, EMPTY_CONTACT, type ContactValue } from "@/components/ContactField";
import { FeeStep } from "@/components/FeeStep";
import { HolidayBuilder } from "@/components/HolidayBuilder";
import { RateBuilder } from "@/components/RateBuilder";
import { SlotBuilder, type SlotDraft } from "@/components/SlotBuilder";
import { Steps } from "@/components/Steps";
import { VerifyGate } from "@/components/VerifyGate";
import { addDaysISO, todayISO } from "@/lib/format";
import { useRegions, useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

const REGION = "IN";
const LABELS = ["Account", "Profile & schedule", "Fee"];
const MODE_OPTIONS: { value: string; label: string }[] = [
  { value: "inperson", label: "In-person" },
  { value: "online", label: "Online" },
];

export default function RegisterHostPage() {
  const { isSignedIn, isVerified, refresh } = useSession();
  const { regions, providerFee } = useRegions();
  const [step, setStep] = useState<1 | 2 | 3>(isSignedIn ? 2 : 1);

  // Step 1 — account
  const [name, setName] = useState("");
  const [contact, setContact] = useState<ContactValue>(EMPTY_CONTACT);
  const [password, setPassword] = useState("");
  const [acctError, setAcctError] = useState<string | null>(null);
  const [acctBusy, setAcctBusy] = useState(false);

  // Step 2 — profile & schedule
  const [city, setCity] = useState("Mumbai");
  const [country, setCountry] = useState(REGION);
  const [tz, setTz] = useState("IST");
  const [credential, setCredential] = useState("");
  const [bio, setBio] = useState("Looking for a steady partner for regular club nights.");
  const [standard, setStandard] = useState("improver");
  const [system, setSystem] = useState("2/1 Game Force, standard carding");
  const [modes, setModes] = useState<string[]>(["inperson", "online"]);
  const [scheduleFrom, setScheduleFrom] = useState(todayISO());
  const [scheduleTo, setScheduleTo] = useState(addDaysISO(todayISO(), 180));
  const [slots, setSlots] = useState<SlotDraft[]>([{ day: "Sat", start: 16, end: 18, cap: 1 }]);
  const [holidays, setHolidays] = useState<string[]>([]);
  const [accomplishments, setAccomplishments] = useState<string[]>([]);
  const [rates, setRates] = useState<HostRate[]>([{ region: REGION, fee: 500 }]);
  const [evidence, setEvidence] = useState("");
  const [profError, setProfError] = useState<string | null>(null);
  const [profBusy, setProfBusy] = useState(false);

  async function continueAccount() {
    setAcctError(null);
    setAcctBusy(true);
    try {
      await api.signup({ password, displayName: name.trim(), role: "host", ...contactPayload(contact) });
      await refresh();
      setStep(2);
    } catch (err) {
      setAcctError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setAcctBusy(false);
    }
  }

  function toggleMode(value: string) {
    setModes((prev) => (prev.includes(value) ? prev.filter((m) => m !== value) : [...prev, value]));
  }

  async function submitProfile() {
    setProfError(null);
    if (!city.trim() || !bio.trim() || !modes.length || !evidence.trim() || !slots.length || !rates.length) {
      setProfError("Please fill in every required field and keep at least one slot and one region rate.");
      return;
    }
    const draft: HostDraft & { evidence: string } = {
      city: city.trim(),
      country,
      timezone: tz.trim(),
      credential: credential.trim(),
      bio: bio.trim(),
      standard,
      system: system.trim(),
      modes,
      scheduleFrom,
      scheduleTo,
      holidays: holidays.filter(Boolean),
      accomplishments: accomplishments.map((a) => a.trim()).filter(Boolean),
      slots,
      rates,
      evidence: evidence.trim(),
    };
    setProfBusy(true);
    try {
      await api.applyAsHost(draft);
      setStep(3);
    } catch (err) {
      setProfError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setProfBusy(false);
    }
  }

  if (step === 3) {
    return (
      <>
        <div className="phead">
          <span className="lab">Register &middot; host &middot; step 3 of 3</span>
          <h1>Application submitted</h1>
        </div>
        <Steps now={3} labels={LABELS} />
        <div className="grid g-side">
          <div className="panel">
            <div className="panel-b">
              <div
                className="note"
                style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginBottom: "var(--s4)" }}
              >
                <h4>Pending review</h4>
                <p className="small" style={{ marginTop: "var(--s2)" }}>
                  Check status any time on your <Link href="/host-dashboard">host dashboard</Link>.
                </p>
              </div>
              <span className="lab">Annual activation fee</span>
              <FeeStep
                region={REGION}
                defaultAmount={providerFee[REGION] ?? 500}
                buttonLabel="Pay & continue"
                noteText="Payments aren't live for this region yet — this records the fee for real, without moving actual money."
                nextHref="/host-dashboard"
                nextLabel="Go to my dashboard"
              />
            </div>
          </div>
          <div className="note note-k">
            <h4>10% commission</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Same as instructors &mdash; {BRAND_NAME} takes 10% of each booked session.
            </p>
          </div>
        </div>
      </>
    );
  }

  if (step === 2) {
    return (
      <>
        <div className="phead">
          <span className="lab">Register &middot; host &middot; step 2 of 3</span>
          <h1>Your profile &amp; schedule</h1>
          <p className="sub">This becomes your application — a {BRAND_NAME} admin reviews it before you appear in the directory.</p>
        </div>
        <Steps now={2} labels={LABELS} />
        <div className="grid g-side">
          <div className="panel">
            <div className="panel-b" style={{ maxWidth: 640 }}>
              {profError && (
                <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>
                  {profError}
                </p>
              )}
              {!isVerified && <VerifyGate action="submit your application" />}
              <div className="grid g-2">
                <label className="field">
                  <span className="lab">
                    City<span className="req">*</span>
                  </span>
                  <input value={city} onChange={(e) => setCity(e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">
                    Country<span className="req">*</span>
                  </span>
                  <select value={country} onChange={(e) => setCountry(e.target.value)}>
                    {Object.keys(regions)
                      .sort()
                      .map((c) => (
                        <option key={c} value={c}>
                          {regions[c]?.name ?? c}
                        </option>
                      ))}
                  </select>
                </label>
              </div>
              <label className="field">
                <span className="lab">
                  Timezone label<span className="req">*</span>
                </span>
                <input value={tz} onChange={(e) => setTz(e.target.value)} />
              </label>
              <label className="field">
                <span className="lab">Credential (optional)</span>
                <input
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="e.g. BFI 1,150 master points"
                />
              </label>
              <label className="field">
                <span className="lab">
                  Bio<span className="req">*</span>
                </span>
                <textarea maxLength={400} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
              </label>
              <div className="grid g-2">
                <label className="field">
                  <span className="lab">
                    Standard<span className="req">*</span>
                  </span>
                  <select value={standard} onChange={(e) => setStandard(e.target.value)}>
                    <option value="improver">Improver</option>
                    <option value="competitive">Competitive</option>
                  </select>
                </label>
                <label className="field">
                  <span className="lab">
                    Bidding system<span className="req">*</span>
                  </span>
                  <input value={system} onChange={(e) => setSystem(e.target.value)} />
                </label>
              </div>
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Modes<span className="req">*</span>
              </span>
              {modes.includes("inperson") && (
                <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                  In-person seekers will see your city and country above as your base — message a seeker to agree on
                  an exact meeting spot before you play.
                </p>
              )}
              <div className="stack-s" style={{ marginBottom: "var(--s4)" }}>
                {MODE_OPTIONS.map((m) => (
                  <label className="chk" key={m.value}>
                    <input type="checkbox" checked={modes.includes(m.value)} onChange={() => toggleMode(m.value)} />{" "}
                    {m.label}
                  </label>
                ))}
              </div>
              <div className="grid g-2">
                <label className="field">
                  <span className="lab">
                    Schedule starts<span className="req">*</span>
                  </span>
                  <input type="date" value={scheduleFrom} onChange={(e) => setScheduleFrom(e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">
                    Schedule ends<span className="req">*</span>
                  </span>
                  <input type="date" value={scheduleTo} onChange={(e) => setScheduleTo(e.target.value)} />
                </label>
              </div>
              <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                Weekly slot(s)<span className="req">*</span>
              </span>
              <SlotBuilder value={slots} onChange={setSlots} hasFormat={false} />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Holidays &amp; breaks
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                Sessions won&rsquo;t run on these dates — booked seekers keep their remaining sessions, the term
                isn&rsquo;t extended to make up for a skipped date.
              </p>
              <HolidayBuilder value={holidays} onChange={setHolidays} />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Accomplishments &amp; experience
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                Titles, master points, years playing, notable results &mdash; shown on your public profile and seen
                by the admin reviewing your application.
              </p>
              <AccomplishmentListBuilder value={accomplishments} onChange={setAccomplishments} />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Per-session fee by region<span className="req">*</span>
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                A seeker sees whichever region&rsquo;s fee matches their own account.
              </p>
              <RateBuilder
                value={rates}
                onChange={setRates}
                regions={regions}
                fields={[{ key: "fee", label: "Fee" }]}
                emptyRow={{ region: REGION, fee: 500 }}
              />
              <label className="field">
                <span className="lab">
                  Evidence for review<span className="req">*</span>
                </span>
                <input
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  placeholder="e.g. club membership since 2015"
                />
              </label>
              <button className="btn btn-p" disabled={profBusy || !isVerified} onClick={submitProfile}>
                Submit application &rarr;
              </button>
            </div>
          </div>
          <div className="note">
            <h4>What review checks</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              An admin reads your evidence and approves or rejects.
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; host &middot; step 1 of 3</span>
        <h1>Create your account</h1>
      </div>
      <Steps now={1} labels={LABELS} />
      <div className="grid g-side">
        <div className="panel">
          <div className="panel-b" style={{ maxWidth: 560 }}>
            {acctError && (
              <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>
                {acctError}
              </p>
            )}
            <label className="field">
              <span className="lab">
                Your name<span className="req">*</span>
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
            <button className="btn btn-p" disabled={acctBusy} onClick={continueAccount}>
              Continue &rarr;
            </button>
          </div>
        </div>
        <div className="note">
          <h4>Already have an account?</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            <Link href="/auth">Sign in</Link> first, then come back here to add the host role.
          </p>
        </div>
      </div>
    </>
  );
}
