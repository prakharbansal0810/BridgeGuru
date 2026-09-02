"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";
import { RoleNotice } from "@/components/RoleNotice";

export default function LearnerAssessmentPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [loading, isSignedIn, router]);

  async function start() {
    setBusy(true); setError(null);
    try { await api.startAssessment(); router.push("/learner-quiz/deal"); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to start the assessment."); setBusy(false); }
  }

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="The adaptive placement" />;
  return <>
    <div className="phead"><span className="lab">Adaptive placement</span><h1>Show how you think across bidding and play</h1><p className="sub">Make a short set of partnership calls, then play a fresh, rules-correct deal as declarer. {BRAND_NAME} reports the two dimensions separately.</p></div>
    <div className="assessment-intro">
      <section className="panel"><div className="panel-b"><span className="lab">What happens</span><div className="assessment-steps"><div><b>1</b><span><strong>Make four bidding decisions</strong><small>Calls use a clearly stated beginner pilot system.</small></span></div><div><b>2</b><span><strong>Plan and play a fresh deal</strong><small>You control declarer and dummy; defenders respond automatically.</small></span></div><div><b>3</b><span><strong>Get a dimensional recommendation</strong><small>Bidding and card play remain separate so the result stays honest.</small></span></div></div></div></section>
      <aside className="note note-k"><h4>Designed to measure decisions</h4><p className="small">The bidding sample is short and diagnostic. The deal is different on every attempt but its play objective remains controlled.</p><ul className="concept-list"><li>Opening strength and shape</li><li>Partnership fit and game level</li><li>Counting, planning and legal play</li></ul></aside>
    </div>
    {error && <p className="feedback">{error}</p>}
    <button className="btn btn-p assessment-start" disabled={busy} onClick={start}>{busy ? "Constructing your deal…" : "Start adaptive assessment →"}</button>
    <p className="small dim" style={{ marginTop: "var(--s2)" }}>Allow approximately 8–12 minutes. There is no timer.</p>
    <p className="small" style={{ marginTop: "var(--s3)" }}><Link href="/learner-quiz/history">View your past assessments →</Link></p>
  </>;
}
