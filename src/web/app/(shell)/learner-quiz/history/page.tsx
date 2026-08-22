"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type PastAssessmentSummary } from "@/lib/api";
import { fmtDate, LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function LearnerQuizHistoryPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [assessments, setAssessments] = useState<PastAssessmentSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => { if (!loading && (!isSignedIn || !hasRole("learner"))) router.replace("/auth"); }, [loading, isSignedIn, hasRole, router]);
  useEffect(() => { if (!hasRole("learner")) return; api.history().then((r) => setAssessments(r.assessments), setError); }, [hasRole]);

  if (!hasRole("learner")) return null;
  if (error) return <ErrorPanel error={error} />;

  return <>
    <div className="phead">
      <span className="lab">Adaptive placement</span>
      <h1>Your past assessments</h1>
      <p className="sub">Revisit any completed deal&rsquo;s trick-by-trick analysis without retaking the assessment.</p>
    </div>
    {assessments === null && <p className="small dim">Loading your past assessments…</p>}
    {assessments && assessments.length === 0 && (
      <div className="note note-k">
        <h4>No completed assessments yet</h4>
        <p className="small">Once you finish one, it&rsquo;ll show up here for as long as you want to come back to it.</p>
      </div>
    )}
    {assessments && assessments.length > 0 && (
      <div className="history-list">
        {assessments.map((a) => (
          <Link key={a.id} href={`/learner-quiz/history/${a.id}`} className="panel history-row">
            <div className="panel-b">
              <div className="history-row-top">
                <span className="badge badge-k">{a.difficulty}</span>
                <span className="small dim">{fmtDate(a.completedAt)}</span>
              </div>
              <div className="history-row-mid">
                <strong>{LEVEL[a.resultLevel || ""] || a.resultLevel || "Result pending"}</strong>
                <span className="small muted">{a.declarerTricksWon != null ? `${a.declarerTricksWon} declarer tricks` : ""}</span>
              </div>
            </div>
          </Link>
        ))}
      </div>
    )}
    <div className="btn-row" style={{ marginTop: "var(--s4)" }}>
      <Link href="/learner-quiz" className="btn btn-p">Start a new assessment</Link>
      <Link href="/learner-dashboard" className="btn btn-q">Back to my learning</Link>
    </div>
  </>;
}
