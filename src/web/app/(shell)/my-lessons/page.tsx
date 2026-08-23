"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { AnimationPlayer } from "@/components/AnimationPlayer";
import { api, type LearnerLessonAssignment } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";

export default function MyLessonsPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [assignments, setAssignments] = useState<LearnerLessonAssignment[] | null>(null);
  const [reflection, setReflection] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const load = useCallback(() => api.learnerLessonAssignments().then(setAssignments, setError), []);

  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [loading, hasRole, router]);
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

  if (!hasRole("learner")) return null;
  if (error) return <ErrorPanel error={error} />;
  if (!assignments) return <p className="small dim">Loading your assigned lessons…</p>;

  return <>
    <div className="phead"><span className="lab">My learning</span><h1>Lessons from your instructor</h1><p className="sub">Each lesson is pinned to the revision your instructor assigned. Completing it updates your reviewed foundation progress.</p></div>
    {!assignments.length ? <div className="note"><h4>No lessons assigned yet</h4><p className="small">Your instructor can attach a tailored lesson to one of your booked classes.</p></div> : assignments.map((assignment) => <section className="panel" style={{ marginBottom: "var(--s4)" }} key={assignment.id}><div className="panel-b">
      <div className="spread"><div><span className="lab">{fmtDate(assignment.occurrenceDate)} · {assignment.instructorName}</span><h2>{assignment.lesson.document.title}</h2></div><span className={assignment.status === "completed" ? "badge badge-k" : "badge"}>{assignment.status}</span></div>
      <p>{assignment.lesson.document.objective}</p>
      <p className="small dim">Assigned revision {assignment.lesson.revisionNumber} · {assignment.lesson.revisionId}</p>
      <div className="lesson-sections">{assignment.lesson.document.sections.map((section, index) => <article className="lesson-section" key={section.conceptVersionId}><div className="spread"><strong>{index + 1}. {section.title}</strong><span className="small dim">{section.minutes} min</span></div><p>{section.explanation}</p>{section.animation&&<div style={{margin:"var(--s4) 0"}}><AnimationPlayer document={section.animation.document}/><p className="small dim">Instructor animation · pinned revision {section.animation.revisionNumber}</p></div>}<div className="note note-k"><h4>Try this</h4><p className="small">{section.activity}</p></div><p className="small muted"><b>Watch for:</b> {section.misconception}</p><p className="small dim">Reviewed source · {section.conceptVersionId}</p></article>)}</div>
      {!!assignment.lesson.document.followUp.length && <div className="note"><h4>Follow-up practice</h4><ul className="concept-list">{assignment.lesson.document.followUp.map((item) => <li key={item}>{item}</li>)}</ul></div>}
      {assignment.status === "assigned" ? <div style={{ marginTop: "var(--s4)" }}><label className="field"><span className="lab">Optional reflection for your instructor</span><textarea rows={3} maxLength={1000} value={reflection[assignment.id] || ""} onChange={(event) => setReflection((old) => ({ ...old, [assignment.id]: event.target.value }))} /></label><button className="btn btn-p" disabled={busy === assignment.id} onClick={() => complete(assignment)}>{busy === assignment.id ? "Saving…" : "Mark lesson complete →"}</button></div> : assignment.reflection && <div className="note note-k" style={{ marginTop: "var(--s4)" }}><h4>Your reflection</h4><p className="small">{assignment.reflection}</p></div>}
    </div></section>)}
  </>;
}
