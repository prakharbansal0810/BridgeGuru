"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type PastAssessmentSummary } from "@/lib/api";
import { fmtDate, LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

/**
 * Everything shown in the stats header, computed client-side from the
 * assessment list already on the page — no extra request, so this stays
 * instant even though a single board's own double-dummy+LLM analysis is
 * deliberately lazy/on-demand (see AnalysisPanel). `assessments` is
 * already most-recent-first (listPastAssessments's own ordering).
 */
function computeStats(assessments: PastAssessmentSummary[]) {
  const tricks = assessments.map((a) => a.declarerTricksWon).filter((n): n is number => n != null);
  const avgTricks = tricks.length ? tricks.reduce((a, b) => a + b, 0) / tricks.length : null;
  const currentLevel = assessments[0]?.resultLevel ?? null;

  // Trend: the most recent half's average declarer tricks against the
  // half before it — needs at least two attempts on each side to mean
  // anything, so stays unset for a short history rather than reading too
  // much into two or three data points.
  let trend: "improving" | "steady" | "declining" | null = null;
  const half = Math.floor(assessments.length / 2);
  if (half >= 2) {
    const recent = assessments.slice(0, half).map((a) => a.declarerTricksWon).filter((n): n is number => n != null);
    const older = assessments.slice(half, half * 2).map((a) => a.declarerTricksWon).filter((n): n is number => n != null);
    if (recent.length && older.length) {
      const diff = recent.reduce((a, b) => a + b, 0) / recent.length - older.reduce((a, b) => a + b, 0) / older.length;
      trend = diff > 0.5 ? "improving" : diff < -0.5 ? "declining" : "steady";
    }
  }
  return { total: assessments.length, currentLevel, avgTricks, trend };
}

const TREND_LABEL = { improving: "Improving ↑", steady: "Steady →", declining: "Declining ↓" } as const;

function StatsHeader({ assessments }: { assessments: PastAssessmentSummary[] }) {
  const stats = useMemo(() => computeStats(assessments), [assessments]);
  return (
    <div className="history-stats">
      <div className="stat-card">
        <span className="stat-value">{stats.total}</span>
        <span className="stat-label">Assessment{stats.total === 1 ? "" : "s"} played</span>
      </div>
      <div className="stat-card">
        <span className="stat-value">{LEVEL[stats.currentLevel || ""] || stats.currentLevel || "—"}</span>
        <span className="stat-label">Current level</span>
      </div>
      <div className="stat-card">
        <span className="stat-value">{stats.avgTricks != null ? stats.avgTricks.toFixed(1) : "—"}</span>
        <span className="stat-label">Avg. declarer tricks</span>
      </div>
      <div className="stat-card">
        <span className={`stat-value stat-trend ${stats.trend || ""}`}>{stats.trend ? TREND_LABEL[stats.trend] : "—"}</span>
        <span className="stat-label">Recent trend</span>
      </div>
    </div>
  );
}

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
      <>
        <StatsHeader assessments={assessments} />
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
                  <span className="small muted">{a.declarerTricksWon != null ? `${a.declarerTricksWon} declarer tricks` : ""}{a.biddingPreferredCount != null ? ` · ${a.biddingPreferredCount}/4 preferred pilot calls` : ""}</span>
                  <span className="history-row-arrow" aria-hidden="true">→</span>
                </div>
              </div>
            </Link>
          ))}
        </div>
      </>
    )}
    <div className="btn-row" style={{ marginTop: "var(--s4)" }}>
      <Link href="/learner-quiz" className="btn btn-p">Start a new assessment</Link>
      <Link href="/learner-dashboard" className="btn btn-q">Back to my learning</Link>
    </div>
  </>;
}
