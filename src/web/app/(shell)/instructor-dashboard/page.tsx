"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type ApplicantStatus, type InstructorOccurrence } from "@/lib/api";
import { fmtDate, fmtHour, LEVEL } from "@/lib/format";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

const POLL_MS = 20_000;

// Ported from src/frontend/screens/instructor-dashboard.html.

function StatusBanner({ status }: { status: ApplicantStatus }) {
  if (status === "verified") return null;
  if (status === "pending")
    return (
      <div className="note note-k" style={{ marginBottom: "var(--s4)" }}>
        <h4>Application pending</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          A {BRAND_NAME} admin hasn&rsquo;t decided yet — check back soon.
        </p>
      </div>
    );
  if (status === "rejected")
    return (
      <div className="note" style={{ borderLeftColor: "var(--warn)", marginBottom: "var(--s4)" }}>
        <h4>Application rejected</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          You can <Link href="/register/instructor">submit a new application</Link>.
        </p>
      </div>
    );
  return (
    <div className="note" style={{ marginBottom: "var(--s4)" }}>
      <h4>No application yet</h4>
      <p className="small" style={{ marginTop: "var(--s2)" }}>
        <Link href="/register/instructor">Apply to become an instructor</Link>.
      </p>
    </div>
  );
}

const FEEDBACK_LABELS: Record<string, string> = {
  lower: "less confident",
  unchanged: "confidence unchanged",
  higher: "more confident",
  too_slow: "pace too slow",
  about_right: "pace about right",
  too_fast: "pace too fast",
  likely: "likely to continue",
  maybe: "may continue",
  unlikely: "unlikely to continue",
  not_ready: "too early to decide",
};

export default function InstructorDashboardPage() {
  const router = useRouter();
  const { user, hasRole, loading: sessionLoading } = useSession();
  const isInstructor = hasRole("instructor");
  const [status, setStatus] = useState<ApplicantStatus | null>(null);
  const [occurrences, setOccurrences] = useState<InstructorOccurrence[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [marked, setMarked] = useState<Record<string, "present" | "absent">>({});

  useEffect(() => {
    if (!sessionLoading && !isInstructor) router.replace("/register/instructor");
  }, [sessionLoading, isInstructor, router]);

  const load = useCallback(() => {
    Promise.all([api.myInstructorStatus(), api.instructorOccurrences().catch(() => [])]).then(
      ([s, occ]) => {
        setStatus(s);
        setOccurrences(occ);
      },
      setError
    );
  }, []);

  useEffect(() => {
    if (isInstructor) load();
  }, [isInstructor, load]);

  usePollWhileFocused(isInstructor ? load : () => {}, POLL_MS);

  async function markAttendance(bookingId: string, slotIndex: number, date: string, present: boolean) {
    try {
      await api.markAttendance(bookingId, slotIndex, date, present);
      setMarked((m) => ({ ...m, [bookingId + slotIndex + date]: present ? "present" : "absent" }));
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  async function joinClass(slotIndex: number, date: string) {
    if (!user) return;
    try {
      await api.joinClass(user.id, slotIndex, date);
      window.open(`/join-class?instr=${user.id}&slot=${slotIndex}&date=${date}`, "_blank");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  if (!isInstructor) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Instructor</span>
        <h1>Teaching workspace</h1>
        <p className="sub">Prepare grounded lessons, review learner context and run upcoming sessions.</p>
      </div>
      <div className="grid g-2" style={{marginBottom:"var(--s4)"}}><Link className="pick" href="/instructor-lessons"><span className="lab">Prepare</span><h3 style={{marginTop:"var(--s2)"}}>Build a lesson</h3><p className="small muted">Generate an editable session from reviewed {BRAND_NAME} foundations.</p></Link><div className="pick" style={{cursor:"default"}}><span className="lab">Deliver</span><h3 style={{marginTop:"var(--s2)"}}>Upcoming classes</h3><p className="small muted">Join sessions and record attendance from the schedule below.</p></div></div>
      {status === null || occurrences === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : (
        <>
          <StatusBanner status={status} />
          {occurrences.length === 0 ? (
            <p className="small dim">
              No classes booked yet{status === "verified" ? " — share your profile link once someone books you." : "."}
            </p>
          ) : (
            occurrences.map((o, i) => {
              const rosterHTML = o.roster
                .map((r) => `${r.learnerName} (${r.learnerLevel ? LEVEL[r.learnerLevel] || r.learnerLevel : "not yet assessed"})`)
                .join(", ");
              return (
                <div className="panel" style={{ marginBottom: "var(--s3)" }} key={i}>
                  <div className="panel-b">
                    <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                      <b>
                        {o.day} {fmtDate(o.date)} &middot; {fmtHour(o.start)}&ndash;{fmtHour(o.end)}
                      </b>
                      <span className="small dim">{o.status}</span>
                    </div>
                    <p className="small dim" style={{ marginTop: 4 }}>
                      {rosterHTML}
                    </p>
                    <div className="btn-row" style={{marginTop:"var(--s2)"}}>{o.roster.map((r)=><Link className="btn btn-q btn-sm" href={`/instructor-learners/${encodeURIComponent(r.learnerId)}`} key={r.learnerId}>{r.learnerName} · learning context</Link>)}</div>
                    <div className="btn-row" style={{ marginTop: 6 }}>
                      {o.status === "today" && (
                        <button className="btn btn-p btn-sm" onClick={() => joinClass(o.slotIndex, o.date)}>
                          Join class &rarr;
                        </button>
                      )}
                      {o.status !== "upcoming" && user && (
                        <a className="btn btn-q btn-sm" href={`/class-notes?instr=${user.id}&slot=${o.slotIndex}&date=${o.date}`}>
                          Class notes
                        </a>
                      )}
                    </div>
                    {o.status !== "upcoming" &&
                      o.roster.map((r) => {
                        const key = r.bookingId + o.slotIndex + o.date;
                        const state = marked[key];
                        return (
                          <div className="row" style={{ gap: 6, alignItems: "center", marginTop: 4 }} key={r.bookingId}>
                            <span className="small">{r.learnerName}:</span>
                            {state ? (
                              <span className="small">{state === "present" ? "Marked present ✓" : "Marked absent ✓"}</span>
                            ) : (
                              <>
                                <button
                                  className="btn btn-q btn-sm"
                                  onClick={() => markAttendance(r.bookingId, o.slotIndex, o.date, true)}
                                >
                                  Present
                                </button>
                                <button
                                  className="btn btn-q btn-sm"
                                  onClick={() => markAttendance(r.bookingId, o.slotIndex, o.date, false)}
                                >
                                  Absent
                                </button>
                              </>
                            )}
                          </div>
                        );
                      })}
                    {o.roster.filter((entry) => entry.feedback).map((entry) => {
                      const feedback = entry.feedback!;
                      return <div className="note note-k" style={{marginTop:"var(--s3)"}} key={`feedback-${entry.bookingId}`}><span className="lab">Learner feedback · {entry.learnerName}</span><h4>{feedback.rating}/5 · {FEEDBACK_LABELS[feedback.confidenceChange]}</h4><p className="small muted">{FEEDBACK_LABELS[feedback.pace]} · {FEEDBACK_LABELS[feedback.renewalIntent]}</p>{feedback.note&&<p className="small" style={{marginTop:"var(--s2)"}}>{feedback.note}</p>}</div>;
                    })}
                  </div>
                </div>
              );
            })
          )}
        </>
      )}
    </>
  );
}
