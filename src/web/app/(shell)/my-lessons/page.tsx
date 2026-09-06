"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { AnimationPlayer } from "@/components/AnimationPlayer";
import { Suited } from "@/components/Suited";
import { api, type AssignedPuzzle, type LearnerLessonAssignment } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

export default function MyLessonsPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [assignments, setAssignments] = useState<LearnerLessonAssignment[] | null>(null);
  const [puzzles, setPuzzles] = useState<AssignedPuzzle[]>([]);
  const [reflection, setReflection] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => {
    api.learnerLessonAssignments().then(setAssignments, setError);
    api.myPuzzles().then((r) => setPuzzles(r.assigned), () => {});
  }, []);

  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [loading, isSignedIn, router]);
  useEffect(() => { if (hasRole("learner")) load(); }, [hasRole, load]);

  async function complete(assignment: LearnerLessonAssignment) {
    setBusy(assignment.id);
    setError(null);
    try {
      await api.completeLearnerLesson(assignment.id, reflection[assignment.id]);
      await load();
    } catch (reason) {
      setError(reason);
    } finally {
      setBusy(null);
    }
  }

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="My lessons" />;
  if (error) return <ErrorPanel error={error} />;
  if (!assignments) return <p className="small dim">Loading your assigned lessons…</p>;

  return <>
    <div className="phead"><span className="lab">My learning</span><h1>Lessons from your instructor</h1><p className="sub">Review the key ideas, practise the assigned hand, and open the full teaching detail whenever you need it.</p></div>
    {!assignments.length ? <div className="note"><h4>No lessons assigned yet</h4><p className="small">Your instructor can attach a tailored lesson to one of your booked classes.</p></div> : assignments.map((assignment) => <section className="panel lesson-assignment" style={{ marginBottom: "var(--s4)" }} key={assignment.id}><div className="panel-b">
      <div className="spread"><div><span className="lab">{fmtDate(assignment.occurrenceDate)} · {assignment.instructorName}</span><h2>{assignment.lesson.document.title}</h2></div><span className={assignment.status === "completed" ? "badge badge-k" : "badge"}>{assignment.status}</span></div>
      <div className="lesson-goal"><span className="lab">What you should be able to do</span><p><Suited>{assignment.lesson.document.objective}</Suited></p></div>
      <section className="lesson-review"><div className="spread"><div><span className="lab">Review the key ideas</span><h3>{assignment.lesson.document.sections.length} things to remember</h3></div><span className="small dim">{assignment.lesson.document.sections.reduce((total, section) => total + section.minutes, 0)} min</span></div><div className="lesson-review-cards">{assignment.lesson.document.sections.map((section, index) => <article className="lesson-review-card" key={section.conceptVersionId}><span className="lesson-review-number">{index + 1}</span><h4>{section.title}</h4><p className="small"><Suited>{section.activity}</Suited></p></article>)}</div></section>
      {!!assignment.practiceAssignments.length&&<section className="lesson-practice"><span className="lab">Assigned practice</span><div className="lesson-practice-list">{assignment.practiceAssignments.map(practice=><article className="lesson-practice-card" key={practice.id}><div className="spread"><div><span className="lab">{practice.journeyVersionId?"Complete hand journey":"Interactive deal"}</span><h3>{practice.title}</h3></div><span className={practice.status==="completed"?"badge badge-k":"badge"}>{practice.status.replace("_"," ")}</span></div><p className="small">{practice.instruction}</p>{practice.journeyVersionId&&<p className="small muted">Auction {practice.biddingStatus}{practice.biddingResult?` · ${practice.biddingResult}`:""} · card play {practice.status.replace("_"," ")}</p>}{practice.status==="completed"&&<p className="small muted">{practice.decisionPointStatus==="correct"?"Key decision demonstrated":practice.decisionPointStatus==="incorrect"?"Key decision marked for review":"Deal completed"} · {practice.declarerTricksWon??0} declarer tricks</p>}{practice.reviewStatus&&<div className={practice.reviewStatus==="follow_up"?"note":"note note-k"}><h4>{practice.reviewStatus==="follow_up"?"Your instructor suggests a follow-up":"Instructor review"}</h4><p className="small">{practice.instructorFeedback||"Your instructor has reviewed this practice."}</p></div>}<Link className="btn btn-p btn-sm" href={`/practice/${practice.id}`}>{practice.status==="assigned"?(practice.biddingStatus==="pending"?"Make the bid":"Start card play"):practice.status==="in_progress"?"Continue practice":"Review deal"} →</Link></article>)}</div></section>}
      <details className="lesson-detail"><summary><span><b>Full lesson and examples</b><small>Explanations, activities, common pitfalls and source evidence</small></span><span aria-hidden="true">+</span></summary><div className="lesson-detail-body"><p className="small dim">This is the complete instructor-assigned lesson · revision {assignment.lesson.revisionNumber}</p><div className="lesson-sections">{assignment.lesson.document.sections.map((section, index) => <article className="lesson-section" key={section.conceptVersionId}><div className="spread"><strong>{index + 1}. {section.title}</strong><span className="small dim">{section.minutes} min</span></div><p><Suited>{section.explanation}</Suited></p>{section.animation&&<div style={{margin:"var(--s4) 0"}}><AnimationPlayer document={section.animation.document}/><p className="small dim">Instructor animation · pinned revision {section.animation.revisionNumber}</p></div>}<div className="note note-k"><h4>Try this</h4><p className="small"><Suited>{section.activity}</Suited></p></div><p className="small muted"><b>Watch for:</b> <Suited>{section.misconception}</Suited></p><p className="small dim">Reviewed source · {section.conceptVersionId}</p></article>)}</div>{!!assignment.lesson.document.followUp.length && <div className="note"><h4>Follow-up practice</h4><ul className="concept-list">{assignment.lesson.document.followUp.map((item) => <li key={item}>{item}</li>)}</ul></div>}</div></details>
      {assignment.status === "assigned" ? <div style={{ marginTop: "var(--s4)" }}><label className="field"><span className="lab">Optional reflection for your instructor</span><textarea rows={3} maxLength={1000} value={reflection[assignment.id] || ""} onChange={(event) => setReflection((old) => ({ ...old, [assignment.id]: event.target.value }))} /></label><button className="btn btn-p" disabled={busy === assignment.id} onClick={() => complete(assignment)}>{busy === assignment.id ? "Saving…" : "Mark lesson complete →"}</button></div> : assignment.reflection && <div className="note note-k" style={{ marginTop: "var(--s4)" }}><h4>Your reflection</h4><p className="small">{assignment.reflection}</p></div>}
    </div></section>)}

    {puzzles.length > 0 && (
      <section className="panel" style={{ marginBottom: "var(--s4)" }}><div className="panel-b">
        <span className="lab">Puzzles from your instructor</span>
        <p className="small dim">One decision each. Solve them signed in so your instructor sees you got it.</p>
        <ul className="puzcreate-list" style={{ marginTop: "var(--s2)" }}>
          {puzzles.map((p) => (
            <li key={p.slug}>
              <div><Link href={`/puzzle/${p.slug}`}>{p.title}</Link><span className="small dim"> · {p.contract} · from {p.assignedBy}</span></div>
              <span className={`small ${p.solved ? "ok" : "dim"}`}>{p.solved ? "✓ solved" : "not yet"}</span>
            </li>
          ))}
        </ul>
      </div></section>
    )}
  </>;
}
