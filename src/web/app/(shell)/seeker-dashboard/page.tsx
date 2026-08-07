"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { ReminderBanner } from "@/components/ReminderBanner";
import { api, type SeekerHostBookingSummary } from "@/lib/api";
import { isInProgress, isReminderWorthy } from "@/lib/bookingReminders";
import { DAYS, fmtDate, fmtHour, todayISO } from "@/lib/format";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";

const POLL_MS = 20_000;

// Ported from src/frontend/screens/seeker-dashboard.html.
export default function SeekerDashboardPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isSeeker = hasRole("seeker");
  const [bookings, setBookings] = useState<SeekerHostBookingSummary[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [cancelling, setCancelling] = useState<string | null>(null);

  const load = useCallback(() => {
    api.seekerBookings().then(setBookings, setError);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isSeeker) router.replace("/register/seeker");
  }, [sessionLoading, isSeeker, router]);

  useEffect(() => {
    if (isSeeker) load();
  }, [isSeeker, load]);

  usePollWhileFocused(isSeeker ? load : () => {}, POLL_MS);

  async function cancel(bookingId: string) {
    if (!confirm("Cancel this booking? This can't be undone.")) return;
    setCancelling(bookingId);
    try {
      await api.cancelHostBooking(bookingId);
      load();
    } catch (err) {
      alert(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setCancelling(null);
    }
  }

  // No per-occurrence dates on this endpoint (unlike learner-dashboard's
  // LearnerOccurrence) — just a weekly day-of-week + hour per booking. Good
  // enough for "does this recur today", which is all a reminder needs;
  // doesn't account for term end dates or holidays (out of scope here).
  const reminder = useMemo(() => {
    if (!bookings) return null;
    const now = new Date();
    const today = todayISO();
    const todayName = DAYS[now.getDay()];
    const candidates = bookings.filter(
      (b) => b.day === todayName && b.start !== null && b.end !== null && isReminderWorthy(today, b.start, b.end, now)
    );
    if (candidates.length === 0) return null;
    candidates.sort((a, b) => (a.start ?? 0) - (b.start ?? 0));
    const b = candidates[0];
    return isInProgress(today, b.start!, b.end!, now)
      ? `Your session with ${b.hostName} is happening now, until ${fmtHour(b.end!)}.`
      : `Your session with ${b.hostName} starts at ${fmtHour(b.start!)} today.`;
  }, [bookings]);

  if (!isSeeker) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Seeker</span>
        <h1>My partner bookings</h1>
      </div>
      {reminder && <ReminderBanner message={reminder} />}
      {bookings === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : bookings.length === 0 ? (
        <div className="note">
          <h4>No bookings yet</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            <a href="/find-partner">Find a partner</a> and book a slot.
          </p>
        </div>
      ) : (
        bookings.map((b) => (
          <div className="panel" style={{ marginBottom: "var(--s3)" }} key={b.bookingId}>
            <div className="panel-b">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <b>{b.hostName}</b>
                <span className="small dim">{fmtDate(b.startDate)} onward</span>
              </div>
              {b.day && (
                <p className="small dim" style={{ marginTop: 4 }}>
                  {b.day} {fmtHour(b.start ?? 0)}&ndash;{fmtHour(b.end ?? 0)} &middot; {b.totalSessions} sessions
                </p>
              )}
              <button
                className="btn btn-q btn-sm"
                style={{ marginTop: 6 }}
                disabled={cancelling === b.bookingId}
                onClick={() => cancel(b.bookingId)}
              >
                Cancel booking
              </button>
            </div>
          </div>
        ))
      )}
    </>
  );
}
