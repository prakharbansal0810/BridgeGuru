"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeSeat, type BridgeCard, type PlacementState } from "@/lib/api";
import { LEVEL } from "@/lib/format";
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
      <h1>Your indicative level was {LEVEL[state.resultLevel || ""] || state.resultLevel}</h1>
      <p className="sub">A completed deal from your assessment history — the same analysis you&rsquo;d see right after finishing it.</p>
    </div>
    <PlacementDimensions state={state} />
    <ResultSummary state={state} />
    {/* Once completed, PlacementState.hands always carries all four seats (see toPublicState). */}
    {state.tricks && <AnalysisPanel tricks={state.tricks} load={() => api.historyAnalysis(id)} contract={state.contract} hands={state.hands as Record<BridgeSeat, BridgeCard[]>} assessmentId={id} />}
    <div className="btn-row" style={{ marginTop: "var(--s4)" }}>
      <Link href="/learner-quiz/history" className="btn btn-q">← All past assessments</Link>
      <Link href="/learner-quiz" className="btn btn-p">Start a new assessment</Link>
    </div>
  </>;
}
