"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeSeat, type BridgeCard, type PlacementState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { AnalysisPanel, PlacementDimensions, ResultSummary } from "../../_shared";

export default function LearnerQuizHistoryDetailPage() {
  const router = useRouter();
  const { id } = useParams<{ id: string }>();
  const { hasRole, isSignedIn, loading } = useSession();
  const [state, setState] = useState<PlacementState | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => { if (!loading && (!isSignedIn || !hasRole("learner"))) router.replace("/auth"); }, [loading, isSignedIn, hasRole, router]);
  useEffect(() => { if (!hasRole("learner") || !id) return; api.historyResult(id).then(setState, setError); }, [hasRole, id]);

  if (!hasRole("learner")) return null;
  if (error) return <ErrorPanel error={error} />;
  if (!state) return <p className="small dim">Loading this assessment…</p>;

  return <>
    <div className="phead">
      <span className="lab">Past assessment</span>
      <h1>Your placement result</h1>
      <p className="sub">Your starting plan and the evidence recorded in this assessment.</p>
    </div>
    <ResultSummary state={state} />
    <PlacementDimensions state={state} />
    {/* Once completed, PlacementState.hands always carries all four seats (see toPublicState). */}
    {state.tricks && <details className="placement-analysis"><summary>Replay and analyse the full deal</summary><AnalysisPanel tricks={state.tricks} load={() => api.historyAnalysis(id)} contract={state.contract} hands={state.hands as Record<BridgeSeat, BridgeCard[]>} assessmentId={id} /></details>}
    <div className="btn-row placement-result-actions">
      <Link href="/learner-quiz/history" className="btn btn-q">← All past assessments</Link>
      <Link href="/learner-quiz" className="btn btn-p">Start a new assessment</Link>
    </div>
  </>;
}
