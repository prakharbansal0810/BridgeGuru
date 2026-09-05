"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { ReminderBanner } from "@/components/ReminderBanner";
import { SessionFeedbackForm } from "@/components/SessionFeedbackForm";
import { api, type DailyLoop, type LearnerOccurrence, type LearnerProgress, type SessionFeedback } from "@/lib/api";
import { isInProgress, isReminderWorthy } from "@/lib/bookingReminders";
import { fmtDate, fmtHour, LEVEL } from "@/lib/format";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";

const POLL_MS = 20_000;
const occurrenceKey = (occurrence: LearnerOccurrence) => `${occurrence.bookingId}|${occurrence.slotIndex}|${occurrence.date}`;

// Ported from src/frontend/screens/learner-dashboard.html.
export default function LearnerDashboardPage() {
  const router = useRouter();
  const { isSignedIn, isChild, user, loading: sessionLoading } = useSession();
  const [sessions, setSessions] = useState<LearnerOccurrence[] | null>(null);
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [loop, setLoop] = useState<DailyLoop | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);
  const [selectedFeedbackKey, setSelectedFeedbackKey] = useState<string | null>(null);

  const load = useCallback(() => {
    Promise.all([api.learnerSessions(), api.learnerProgress()]).then(([loadedSessions, loadedProgress]) => { setSessions(loadedSessions); setProgress(loadedProgress); }, setError);
    api.today().then(setLoop, () => {});
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isSignedIn) router.replace("/auth");
  }, [sessionLoading, isSignedIn, router]);

  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  usePollWhileFocused(isSignedIn ? load : () => {}, POLL_MS);

  async function joinClass(instructorId: string, slotIndex: number, date: string) {
    try {
      await api.joinClass(instructorId, slotIndex, date);
      window.open(`/join-class?instr=${instructorId}&slot=${slotIndex}&date=${date}`, "_blank");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  async function cancelBooking(bookingId: string) {
    if (!confirm("Cancel this booking? Every remaining class in it will stop appearing here. This can't be undone."))
      return;
    setCancelling(bookingId);
    try {
      await api.cancelInstructorBooking(bookingId);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setCancelling(null);
    }
  }

  function feedbackSaved(occurrence: LearnerOccurrence, feedback: SessionFeedback) {
    setSelectedFeedbackKey(occurrenceKey(occurrence));
    setSessions((current) => current?.map((item) =>
      item.bookingId === occurrence.bookingId && item.slotIndex === occurrence.slotIndex && item.date === occurrence.date
        ? { ...item, feedback }
        : item
    ) ?? null);
  }

  const reminder = useMemo(() => {
    if (!sessions) return null;
    const now = new Date();
    const candidates = sessions.filter((s) => s.status === "today" && isReminderWorthy(s.date, s.start, s.end, now));
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => a.start - b.start);
    const s = candidates[0];
    return isInProgress(s.date, s.start, s.end, now)
      ? `Your class with ${s.instructorName} is happening now, until ${fmtHour(s.end)}.`
      : `Your class with ${s.instructorName} starts at ${fmtHour(s.start)} today.`;
  }, [sessions]);

  const upcomingSessions = useMemo(() => (sessions ?? [])
    .filter((session) => session.status === "today" || session.status === "upcoming")
    .sort((a, b) => a.date === b.date ? a.start - b.start : a.date.localeCompare(b.date)), [sessions]);
  const completedSessions = useMemo(() => (sessions ?? []).filter((session) => session.status === "completed"), [sessions]);
  const pendingFeedback = useMemo(() => completedSessions.filter((session) => session.feedbackEligible && !session.feedback), [completedSessions]);
  const activeFeedback = selectedFeedbackKey
    ? (sessions ?? []).find((session) => occurrenceKey(session) === selectedFeedbackKey) ?? null
    : null;
  const nextSession = upcomingSessions[0] ?? null;
  const laterSessions = upcomingSessions.slice(1);

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">{isChild ? "My learning" : "Learner workspace"}</span>
        <h1>Your learning journey</h1>
        {user?.learnerLevel && (
          <p className="sub">Your level: {LEVEL[user.learnerLevel] || user.learnerLevel}</p>
        )}
      </div>
      {reminder && <ReminderBanner message={reminder} />}
      {progress && <section className="learning-next" style={{marginBottom:"var(--s4)"}}><div><span className="lab">Recommended now</span><h2>{progress.nextAction.title}</h2><p>{progress.nextAction.reason}</p></div><Link className="btn btn-p" href={progress.nextAction.href}>Continue →</Link></section>}
      {nextSession && (
        <section className="learner-next-class">
          <div className="learner-next-date"><span>{nextSession.day}</span><strong>{fmtDate(nextSession.date)}</strong></div>
          <div><span className="lab">Next class</span><h2>{nextSession.instructorName}</h2><p>{fmtHour(nextSession.start)}&ndash;{fmtHour(nextSession.end)}</p></div>
          <div className="btn-row learner-next-actions">
            {nextSession.status === "today" && <button className="btn btn-p btn-sm" onClick={() => joinClass(nextSession.instructorId, nextSession.slotIndex, nextSession.date)}>Join class &rarr;</button>}
            {nextSession.status === "today" && <a className="btn btn-q btn-sm" href={`/class-notes?instr=${nextSession.instructorId}&slot=${nextSession.slotIndex}&date=${nextSession.date}`}>Class notes</a>}
            <button className="btn btn-q btn-sm" disabled={cancelling === nextSession.bookingId} onClick={() => cancelBooking(nextSession.bookingId)}>Cancel booking</button>
          </div>
        </section>
      )}
      {!!laterSessions.length && (
        <details className="learner-schedule-details">
          <summary>View {laterSessions.length} later class{laterSessions.length === 1 ? "" : "es"}</summary>
          <div className="learner-schedule-list">
            {laterSessions.map((session) => {
              const isFirstForBooking = upcomingSessions.find((item) => item.bookingId === session.bookingId) === session;
              return <div className="learner-schedule-row" key={occurrenceKey(session)}><span><b>{session.day} {fmtDate(session.date)}</b><small>{session.instructorName} · {fmtHour(session.start)}&ndash;{fmtHour(session.end)}</small></span>{isFirstForBooking && <button className="learner-row-action" disabled={cancelling === session.bookingId} onClick={() => cancelBooking(session.bookingId)}>Cancel booking</button>}</div>;
            })}
          </div>
        </details>
      )}
      <nav className="learner-shortcuts" aria-label="Learning shortcuts">
        <Link href="/today"><b>Today</b><span>{loop ? loop.loopComplete ? "Complete" : `${loop.surfaces.filter((surface) => !surface.doneToday).length} activities left` : "Daily practice"}</span></Link>
        <Link href="/my-lessons"><b>My lessons</b><span>Instructor assignments</span></Link>
        <Link href="/foundations"><b>Foundations</b><span>Build essential skills</span></Link>
        <Link href="/progress"><b>Progress</b><span>Evidence and next steps</span></Link>
      </nav>
      {user && !user.learnerLevel && (
        <div className="note" style={{ marginBottom: "var(--s4)" }}>
          <h4>Get a more relevant learning plan</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Complete a short placement check so your instructor can start with the right concepts and level of challenge.
          </p>
          <Link href="/learner-quiz" className="btn btn-p btn-sm" style={{ marginTop: "var(--s2)" }}>
            Find my level &rarr;
          </Link>
        </div>
      )}
      {sessions === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : sessions.length === 0 ? (
        <div className="note">
          <h4>No classes booked yet</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            <a href="/find-instructor">Find an instructor</a> and book a slot.
          </p>
        </div>
      ) : <>
        {activeFeedback ? (
          <section className="learner-feedback-focus panel"><div className="panel-b">
            <div className="spread"><div><span className="lab">Session feedback</span><h2>{activeFeedback.instructorName} · {fmtDate(activeFeedback.date)}</h2></div><button type="button" className="btn btn-q btn-sm" onClick={() => setSelectedFeedbackKey(null)}>Close</button></div>
            <SessionFeedbackForm key={occurrenceKey(activeFeedback)} occurrence={activeFeedback} onSaved={(feedback) => feedbackSaved(activeFeedback, feedback)} />
          </div></section>
        ) : pendingFeedback[0] ? (
          <section className="learner-feedback-prompt">
            <div><span className="lab">Feedback due{pendingFeedback.length > 1 ? ` · 1 of ${pendingFeedback.length}` : ""}</span><h2>How was your class with {pendingFeedback[0].instructorName}?</h2><p>One short response helps your instructor plan what comes next.</p></div>
            <button type="button" className="btn btn-p" onClick={() => setSelectedFeedbackKey(occurrenceKey(pendingFeedback[0]))}>Give feedback</button>
          </section>
        ) : null}

        {!!completedSessions.length && <section className="learner-history">
          <div className="learner-section-head"><div><span className="lab">Recent activity</span><h2>Completed classes</h2></div><span className="small dim">{completedSessions.length} total</span></div>
          <div className="learner-history-list">
            {completedSessions.slice(0, 6).map((session) => <div className="learner-history-row" key={occurrenceKey(session)}>
              <time>{fmtDate(session.date)}</time>
              <span><b>{session.instructorName}</b><small>{session.day} · {fmtHour(session.start)}&ndash;{fmtHour(session.end)}</small></span>
              <span className="learner-history-state">{session.attendance === false ? "Absent" : session.feedback ? "Feedback saved" : session.feedbackEligible ? "Feedback due" : "Completed"}</span>
              <span className="learner-history-actions"><a href={`/class-notes?instr=${session.instructorId}&slot=${session.slotIndex}&date=${session.date}`}>Class notes</a>{session.feedbackEligible && <button type="button" onClick={() => setSelectedFeedbackKey(occurrenceKey(session))}>{session.feedback ? "Edit feedback" : "Give feedback"}</button>}</span>
            </div>)}
          </div>
          {completedSessions.length > 6 && <details className="learner-older-history"><summary>Show {completedSessions.length - 6} older classes</summary><div className="learner-history-list">{completedSessions.slice(6).map((session) => <div className="learner-history-row" key={occurrenceKey(session)}><time>{fmtDate(session.date)}</time><span><b>{session.instructorName}</b><small>{session.day} · {fmtHour(session.start)}&ndash;{fmtHour(session.end)}</small></span><span className="learner-history-state">{session.attendance === false ? "Absent" : session.feedback ? "Feedback saved" : session.feedbackEligible ? "Feedback due" : "Completed"}</span><span className="learner-history-actions"><a href={`/class-notes?instr=${session.instructorId}&slot=${session.slotIndex}&date=${session.date}`}>Class notes</a>{session.feedbackEligible && <button type="button" onClick={() => setSelectedFeedbackKey(occurrenceKey(session))}>{session.feedback ? "Edit feedback" : "Give feedback"}</button>}</span></div>)}</div></details>}
        </section>}
      </>}
    </>
  );
}
