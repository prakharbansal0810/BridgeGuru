"use client";

import Link from "next/link";
import { useState } from "react";
import { api, type InstructorDraft, type InstructorRate } from "@/lib/api";
import { AccomplishmentListBuilder } from "@/components/AccomplishmentListBuilder";
import { ContactField, contactPayload, EMPTY_CONTACT, type ContactValue } from "@/components/ContactField";
import { FeeStep } from "@/components/FeeStep";
import { HolidayBuilder } from "@/components/HolidayBuilder";
import { LocationListBuilder } from "@/components/LocationListBuilder";
import { RateBuilder } from "@/components/RateBuilder";
import { SlotBuilder, type SlotDraft } from "@/components/SlotBuilder";
import { Steps } from "@/components/Steps";
import { VerifyGate } from "@/components/VerifyGate";
import { addDaysISO, todayISO } from "@/lib/format";
import { useRegions, useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

const REGION = "IN";
const LABELS = ["Account", "Profile & schedule", "Fee"];
const LEVEL_OPTIONS: { value: string; label: string }[] = [
  { value: "beginner", label: "Beginners" },
  { value: "improver", label: "Improvers" },
  { value: "competitive", label: "Competitive" },
];
const MODE_OPTIONS: { value: string; label: string }[] = [
  { value: "online", label: "Online (video)" },
  { value: "inperson", label: "In-person" },
];

export default function RegisterInstructorPage() {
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
  const [city, setCity] = useState("Pune");
  const [country, setCountry] = useState(REGION);
  const [tz, setTz] = useState("IST");
  const [langs, setLangs] = useState("English");
  const [credential, setCredential] = useState("");
  const [bio, setBio] = useState("I teach the way I wish I had been taught.");
  const [levels, setLevels] = useState<string[]>(["beginner"]);
  const [modes, setModes] = useState<string[]>(["online"]);
  const [offlineLocations, setOfflineLocations] = useState<string[]>([]);
  const [scheduleFrom, setScheduleFrom] = useState(todayISO());
  const [scheduleTo, setScheduleTo] = useState(addDaysISO(todayISO(), 180));
  const [slots, setSlots] = useState<SlotDraft[]>([{ day: "Mon", start: 18, end: 20, fmt: "group", cap: 6 }]);
  const [holidays, setHolidays] = useState<string[]>([]);
  const [accomplishments, setAccomplishments] = useState<string[]>([]);
  const [rates, setRates] = useState<InstructorRate[]>([{ region: REGION, one: 1000, grp: 500 }]);
  const [evidence, setEvidence] = useState("");
  const [profError, setProfError] = useState<string | null>(null);
  const [profBusy, setProfBusy] = useState(false);

  async function continueAccount() {
    setAcctError(null);
    setAcctBusy(true);
    try {
      await api.signup({ password, displayName: name.trim(), role: "instructor", ...contactPayload(contact) });
      await refresh();
      setStep(2);
    } catch (err) {
      setAcctError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setAcctBusy(false);
    }
  }

  function toggleLevel(value: string) {
    setLevels((prev) => (prev.includes(value) ? prev.filter((l) => l !== value) : [...prev, value]));
  }

  function toggleMode(value: string) {
    setModes((prev) => (prev.includes(value) ? prev.filter((m) => m !== value) : [...prev, value]));
  }

  const cleanedOfflineLocations = offlineLocations.map((l) => l.trim()).filter(Boolean);

  async function submitProfile() {
    setProfError(null);
    if (!city.trim() || !bio.trim() || !levels.length || !evidence.trim() || !slots.length || !rates.length || !modes.length) {
      setProfError("Please fill in every required field and keep at least one slot and one region rate.");
      return;
    }
    if (modes.includes("inperson") && !cleanedOfflineLocations.length) {
      setProfError("Add at least one location you can teach in-person, or remove the in-person mode.");
      return;
    }
    const draft: InstructorDraft & { evidence: string } = {
      city: city.trim(),
      country,
      timezone: tz.trim(),
      languages: langs.trim(),
      credential: credential.trim(),
      bio: bio.trim(),
      levels,
      modes,
      offlineLocations: cleanedOfflineLocations,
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
      await api.applyAsInstructor(draft);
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
          <span className="lab">Register &middot; instructor &middot; step 3 of 3</span>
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
                  An admin will approve or reject it — check status any time on your{" "}
                  <Link href="/instructor-dashboard">instructor dashboard</Link>.
                </p>
              </div>
              <span className="lab">Annual activation fee</span>
              <FeeStep
                region={REGION}
                defaultAmount={providerFee[REGION] ?? 500}
                buttonLabel="Pay & continue"
                noteText="Payments aren't live for this region yet — this records the fee for real, without moving actual money."
                nextHref="/instructor-dashboard"
                nextLabel="Go to my dashboard"
              />
            </div>
          </div>
          <div className="note note-k">
            <h4>10% commission</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Same as every host &mdash; {BRAND_NAME} takes 10% of each booked class.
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
          <span className="lab">Register &middot; instructor &middot; step 2 of 3</span>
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
                <span className="lab">
                  Languages<span className="req">*</span>
                </span>
                <input value={langs} onChange={(e) => setLangs(e.target.value)} />
              </label>
              <label className="field">
                <span className="lab">Credential (federation, master points — optional)</span>
                <input
                  value={credential}
                  onChange={(e) => setCredential(e.target.value)}
                  placeholder="e.g. BFI 640 master points"
                />
              </label>
              <label className="field">
                <span className="lab">
                  Bio<span className="req">*</span>
                </span>
                <textarea maxLength={400} rows={3} value={bio} onChange={(e) => setBio(e.target.value)} />
              </label>
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Levels you teach<span className="req">*</span>
              </span>
              <div className="stack-s" style={{ marginBottom: "var(--s4)" }}>
                {LEVEL_OPTIONS.map((l) => (
                  <label className="chk" key={l.value}>
                    <input type="checkbox" checked={levels.includes(l.value)} onChange={() => toggleLevel(l.value)} />{" "}
                    {l.label}
                  </label>
                ))}
              </div>
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                How you teach<span className="req">*</span>
              </span>
              <div className="stack-s" style={{ marginBottom: "var(--s3)" }}>
                {MODE_OPTIONS.map((m) => (
                  <label className="chk" key={m.value}>
                    <input type="checkbox" checked={modes.includes(m.value)} onChange={() => toggleMode(m.value)} />{" "}
                    {m.label}
                  </label>
                ))}
              </div>
              {modes.includes("inperson") && (
                <>
                  <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                    In-person locations<span className="req">*</span>
                  </span>
                  <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                    Cities or areas you can teach in-person &mdash; message a learner to agree on an exact venue
                    before class.
                  </p>
                  <LocationListBuilder value={offlineLocations} onChange={setOfflineLocations} />
                </>
              )}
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
                Weekly slots<span className="req">*</span>
              </span>
              <SlotBuilder value={slots} onChange={setSlots} hasFormat />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Holidays &amp; breaks
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                Classes won&rsquo;t run on these dates — booked learners keep their remaining sessions, the term
                isn&rsquo;t extended to make up for a skipped date.
              </p>
              <HolidayBuilder value={holidays} onChange={setHolidays} />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Accomplishments &amp; experience
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                Titles, master points, years teaching, notable results &mdash; shown on your public profile and seen
                by the admin reviewing your application.
              </p>
              <AccomplishmentListBuilder value={accomplishments} onChange={setAccomplishments} />
              <span className="lab" style={{ display: "block", margin: "var(--s3) 0 var(--s2)" }}>
                Rates by region<span className="req">*</span>
              </span>
              <p className="small dim" style={{ marginBottom: "var(--s2)" }}>
                An hourly 1:1 rate and an hourly group rate, per region &mdash; a learner sees whichever region&rsquo;s
                rate matches their own account.
              </p>
              <RateBuilder
                value={rates}
                onChange={setRates}
                regions={regions}
                fields={[
                  { key: "one", label: "1:1/hr" },
                  { key: "grp", label: "Group/hr" },
                ]}
                emptyRow={{ region: REGION, one: 1000, grp: 500 }}
              />
              <label className="field">
                <span className="lab">
                  Evidence for review<span className="req">*</span>
                </span>
                <input
                  value={evidence}
                  onChange={(e) => setEvidence(e.target.value)}
                  placeholder="e.g. 2 references, Mumbai Bridge Club"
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
              An admin reads your evidence and approves or rejects — see the verification ribbon meaning on the
              directory pages.
            </p>
          </div>
        </div>
      </>
    );
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Register &middot; instructor &middot; step 1 of 3</span>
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
            <Link href="/auth">Sign in</Link> first, then come back here to add the instructor role.
          </p>
        </div>
      </div>
    </>
  );
}
