"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type LearnerOccurrence } from "@/lib/api";
import { fmtDate, fmtHour } from "@/lib/format";
import { useSession } from "@/lib/session";

// Ported from src/frontend/screens/learner-dashboard.html.
export default function LearnerDashboardPage() {
  const router = useRouter();
  const { isSignedIn, isChild, loading: sessionLoading } = useSession();
  const [sessions, setSessions] = useState<LearnerOccurrence[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const load = useCallback(() => {
    api.learnerSessions().then(setSessions, setError);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isSignedIn) router.replace("/auth");
  }, [sessionLoading, isSignedIn, router]);

  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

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

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

  // One "Cancel booking" action per distinct bookingId, shown once — on
  // that booking's first (earliest, since sessions are pre-sorted)
  // occurrence row — rather than repeated on every dated row it produced.
  const firstOccurrenceOfBooking = new Set<string>();

  return (
    <>
      <div className="phead">
        <span className="lab">{isChild ? "My classes" : "Learner"}</span>
        <h1>My schedule</h1>
      </div>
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
              </div>
            </div>
          );
        })
      )}
    </>
  );
}
