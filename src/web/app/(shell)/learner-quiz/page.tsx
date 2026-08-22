"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

export default function LearnerAssessmentPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!loading && (!isSignedIn || !hasRole("learner"))) router.replace("/auth"); }, [loading, isSignedIn, hasRole, router]);

  async function start() {
    setBusy(true); setError(null);
    try { await api.startAssessment(); router.push("/learner-quiz/deal"); }
    catch (err) { setError(err instanceof Error ? err.message : "Unable to start the assessment."); setBusy(false); }
  }

  if (!hasRole("learner")) return null;
  return <>
    <div className="phead"><span className="lab">Adaptive placement</span><h1>Show how you think at the Bridge table</h1><p className="sub">No memorised questionnaire. {BRAND_NAME} constructs a fresh, rules-correct deal and observes the decisions you make as declarer.</p></div>
    <div className="assessment-intro">
      <section className="panel"><div className="panel-b"><span className="lab">What happens</span><div className="assessment-steps"><div><b>1</b><span><strong>Receive a fresh deal</strong><small>The cards are generated under controlled teaching constraints.</small></span></div><div><b>2</b><span><strong>Plan and play</strong><small>You control declarer and dummy; defenders respond automatically.</small></span></div><div><b>3</b><span><strong>Get a learning recommendation</strong><small>Your result reflects observed play and adapts to your current level.</small></span></div></div></div></section>
      <aside className="note note-k"><h4>Designed to measure decisions</h4><p className="small">The deal is different on every attempt, but its learning objective remains controlled. This makes the result more meaningful and auditable than a general-knowledge score.</p><ul className="concept-list"><li>Legal play and following suit</li><li>Counting and planning</li><li>Recognising a key card-play opportunity</li></ul></aside>
    </div>
    {error && <p className="feedback">{error}</p>}
    <button className="btn btn-p assessment-start" disabled={busy} onClick={start}>{busy ? "Constructing your deal…" : "Start adaptive assessment →"}</button>
    <p className="small dim" style={{ marginTop: "var(--s2)" }}>Allow approximately 8–12 minutes. There is no timer.</p>
    <p className="small" style={{ marginTop: "var(--s3)" }}><Link href="/learner-quiz/history">View your past assessments →</Link></p>
  </>;
}
