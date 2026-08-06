"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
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

  useEffect(() => {
    if (!sessionLoading && !isSignedIn) router.replace("/auth");
  }, [sessionLoading, isSignedIn, router]);

  useEffect(() => {
    if (!isSignedIn) return;
    api.learnerSessions().then(setSessions, setError);
  }, [isSignedIn]);

  async function joinClass(instructorId: string, slotIndex: number, date: string) {
    try {
      await api.joinClass(instructorId, slotIndex, date);
      window.open(`/join-class?instr=${instructorId}&slot=${slotIndex}&date=${date}`, "_blank");
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    }
  }

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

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
        sessions.map((s, i) => (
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
              {s.status === "today" && (
                <button
                  className="btn btn-p btn-sm"
                  style={{ marginTop: 6 }}
                  onClick={() => joinClass(s.instructorId, s.slotIndex, s.date)}
                >
                  Join class &rarr;
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
