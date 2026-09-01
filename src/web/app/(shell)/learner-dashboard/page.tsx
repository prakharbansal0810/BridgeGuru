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

// Ported from src/frontend/screens/learner-dashboard.html.
export default function LearnerDashboardPage() {
  const router = useRouter();
  const { isSignedIn, isChild, user, loading: sessionLoading } = useSession();
  const [sessions, setSessions] = useState<LearnerOccurrence[] | null>(null);
  const [progress, setProgress] = useState<LearnerProgress | null>(null);
  const [loop, setLoop] = useState<DailyLoop | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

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

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

  // One "Cancel booking" action per distinct bookingId, shown once — on
  // that booking's first (earliest, since sessions are pre-sorted)
  // occurrence row — rather than repeated on every dated row it produced.
  const firstOccurrenceOfBooking = new Set<string>();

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
      {loop && !loop.loopComplete && (
        <Link href="/today" className="today-nudge">
          <span className="lab">Your day</span>
          <b>{loop.surfaces.filter((s) => !s.doneToday).length} of 3 left</b>
          <span className="small">
            {loop.loopStreak > 0 ? `${loop.loopStreak}-day streak — keep it going` : "Start a streak today"} →
          </span>
        </Link>
      )}
      {progress && <section className="learning-next" style={{marginBottom:"var(--s4)"}}><div><span className="lab">Recommended now</span><h2>{progress.nextAction.title}</h2><p>{progress.nextAction.reason}</p></div><Link className="btn btn-p" href={progress.nextAction.href}>Continue →</Link></section>}
      <div className="grid g-2" style={{ marginBottom: "var(--s4)" }}>
        <Link href="/foundations" className="pick"><span className="lab">Learn</span><h3 style={{ marginTop: "var(--s2)" }}>Bridge foundations</h3><p className="small muted">Build or refresh the essential ideas behind every hand.</p></Link>
        <Link href="/my-lessons" className="pick"><span className="lab">Instructor-guided</span><h3 style={{ marginTop: "var(--s2)" }}>My assigned lessons</h3><p className="small muted">Review the exact lesson revision your instructor prepared for you.</p></Link>
        <Link href="/learner-quiz" className="pick"><span className="lab">Assess</span><h3 style={{ marginTop: "var(--s2)" }}>Find your level</h3><p className="small muted">Identify a suitable starting point for your next session.</p></Link>
        <Link href="/progress" className="pick"><span className="lab">Review</span><h3 style={{ marginTop: "var(--s2)" }}>My progress and next steps</h3><p className="small muted">See the evidence behind your learning path—not just a single score.</p></Link>
      </div>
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
      ) : (
        sessions.map((s, i) => {
          const isFirst = !firstOccurrenceOfBooking.has(s.bookingId);
          firstOccurrenceOfBooking.add(s.bookingId);
          return (
            <div className="panel" style={{ marginBottom: "var(--s3)" }} key={i}>
              <div className="panel-b">
                <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                  <b>
                    {s.instructorName} &middot; {s.day} {fmtDate(s.date)}
                  </b>
                  <span className="small dim">{s.status}</span>
                </div>
                <p className="small dim" style={{ marginTop: 4 }}>
                  {fmtHour(s.start)}&ndash;{fmtHour(s.end)}
                </p>
                <div className="row" style={{ gap: "var(--s2)", marginTop: 6 }}>
                  {s.status === "today" && (
                    <button className="btn btn-p btn-sm" onClick={() => joinClass(s.instructorId, s.slotIndex, s.date)}>
                      Join class &rarr;
                    </button>
                  )}
                  {(s.status === "today" || s.status === "completed") && (
                    <a className="btn btn-q btn-sm" href={`/class-notes?instr=${s.instructorId}&slot=${s.slotIndex}&date=${s.date}`}>
                      Class notes
                    </a>
                  )}
                  {isFirst && (
                    <button
                      className="btn btn-q btn-sm"
                      disabled={cancelling === s.bookingId}
                      onClick={() => cancelBooking(s.bookingId)}
                    >
                      Cancel booking
                    </button>
                  )}
                </div>
                {(s.feedback || (s.attendance !== false && (s.status === "completed" || (s.status === "today" && s.attendance === true)))) && (
                  <SessionFeedbackForm occurrence={s} onSaved={(feedback) => feedbackSaved(s, feedback)} />
                )}
              </div>
            </div>
          );
        })
      )}
    </>
  );
}
