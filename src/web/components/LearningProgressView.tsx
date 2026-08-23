import Link from "next/link";
import type { ConceptLearningStatus, LearnerProgress } from "@/lib/api";
import { LEVEL } from "@/lib/format";

const STATUS_LABEL: Record<ConceptLearningStatus, string> = { not_started: "Not started", learning: "Learning", demonstrated: "Demonstrated", needs_review: "Needs review" };
const STATUS_CLASS: Record<ConceptLearningStatus, string> = { not_started: "badge", learning: "badge badge-a", demonstrated: "badge badge-g", needs_review: "badge badge-w" };

export function LearningProgressView({ progress, instructorView = false }: { progress: LearnerProgress; instructorView?: boolean }) {
  const { summary } = progress;
  const visibleConcepts = [...progress.concepts].sort((a, b) => {
    const order: Record<ConceptLearningStatus, number> = { needs_review: 0, learning: 1, not_started: 2, demonstrated: 3 };
    return order[a.status] - order[b.status];
  });
  return <>
    <section className="learning-next"><div><span className="lab">{instructorView ? "Suggested learner next step" : "Your next best action"}</span><h2>{progress.nextAction.title}</h2><p>{progress.nextAction.reason}</p><small>Recommendation policy · {progress.policyVersion}</small></div>{instructorView ? <span className="badge badge-a">Instructor decides</span> : <Link className="btn btn-p" href={progress.nextAction.href}>Continue →</Link>}</section>
    <div className="learning-metrics">
      <article><strong>{summary.foundationsCompleted}/{summary.foundationsTotal}</strong><span>Foundations completed</span></article>
      <article><strong>{summary.completedLessons}</strong><span>Instructor lessons completed</span></article>
      <article><strong>{summary.completedPracticeDeals}</strong><span>Assigned deals completed</span></article>
      <article><strong>{summary.instructorReviewedPractice}</strong><span>Instructor reviews</span></article>
      <article><strong>{summary.instructorFollowUps}</strong><span>Follow-ups requested</span></article>
      <article><strong>{summary.biddingAttempts}</strong><span>Independent bidding decisions</span></article>
      <article><strong>{summary.attendedSessions}</strong><span>Sessions attended</span></article>
    </div>
    <section className="panel" style={{ marginBottom: "var(--s4)" }}><div className="panel-b"><div className="spread"><div><span className="lab">Latest placement evidence</span><h2>{progress.learner.level ? LEVEL[progress.learner.level] || progress.learner.level : "Not yet assessed"}</h2></div>{progress.latestPlacement && !instructorView && <Link className="btn btn-q btn-sm" href={`/learner-quiz/history/${progress.latestPlacement.id}`}>Review assessment</Link>}</div>{progress.latestPlacement ? <div className="learning-dimensions"><div><b>Bidding</b><p className="small">{progress.latestPlacement.bidding?.interpretation || "Short bidding sample recorded"}</p><span className="small dim">{progress.latestPlacement.bidding?.preferred ?? 0} preferred · {progress.latestPlacement.bidding?.acceptable ?? 0} accepted · {progress.latestPlacement.bidding?.review ?? 0} review</span></div><div><b>Card play</b><p className="small">{progress.latestPlacement.cardPlay?.decisionPointStatus === "correct" ? "Key decision demonstrated" : "Key decision needs review"}</p><span className="small dim">{progress.latestPlacement.declarerTricksWon ?? 0} declarer tricks in fixed 3NT calibration</span></div></div> : <p className="small muted">No completed placement yet. The learning path will become more specific after bidding and card-play evidence are available.</p>}</div></section>
    <section><div className="spread" style={{ marginBottom: "var(--s3)" }}><div><span className="lab">Concept projection</span><h2>What the evidence currently says</h2></div><div className="learning-status-counts"><span>{summary.concepts.demonstrated} demonstrated</span><span>{summary.concepts.needs_review} review</span></div></div><p className="small muted" style={{ marginBottom: "var(--s3)" }}>Completing content records learning activity; only decision evidence marks a concept demonstrated. Your instructor can interpret or override the suggested emphasis.</p><div className="learning-concepts">{visibleConcepts.map((concept) => <article key={concept.versionId}><div className="spread"><strong>{concept.title}</strong><span className={STATUS_CLASS[concept.status]}>{STATUS_LABEL[concept.status]}</span></div><p className="small muted">{concept.reasons.join(" · ")}</p><div>{concept.topics.map((topic) => <span className="learning-topic" key={topic}>{topic}</span>)}</div></article>)}</div></section>
  </>;
}
