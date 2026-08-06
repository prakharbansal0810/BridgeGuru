"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type SeekerHostBookingSummary } from "@/lib/api";
import { fmtDate, fmtHour } from "@/lib/format";
import { useSession } from "@/lib/session";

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

  if (!isSeeker) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Seeker</span>
        <h1>My partner bookings</h1>
      </div>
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
