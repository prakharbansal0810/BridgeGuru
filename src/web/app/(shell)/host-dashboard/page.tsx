"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type ApplicantStatus, type HostOccurrence } from "@/lib/api";
import { fmtDate, fmtHour } from "@/lib/format";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

const POLL_MS = 20_000;

// Ported from src/frontend/screens/host-dashboard.html.

function StatusBanner({ status }: { status: ApplicantStatus }) {
  if (status === "verified") return null;
  if (status === "pending")
    return (
      <div className="note note-k" style={{ marginBottom: "var(--s4)" }}>
        <h4>Application pending</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          A {BRAND_NAME} admin hasn&rsquo;t decided yet.
        </p>
      </div>
    );
  if (status === "rejected")
    return (
      <div className="note" style={{ borderLeftColor: "var(--warn)", marginBottom: "var(--s4)" }}>
        <h4>Application rejected</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          You can <Link href="/register/host">submit a new application</Link>.
        </p>
      </div>
    );
  return (
    <div className="note" style={{ marginBottom: "var(--s4)" }}>
      <h4>No application yet</h4>
      <p className="small" style={{ marginTop: "var(--s2)" }}>
        <Link href="/register/host">Apply to become a host</Link>.
      </p>
    </div>
  );
}

export default function HostDashboardPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isHost = hasRole("host");
  const [status, setStatus] = useState<ApplicantStatus | null>(null);
  const [occurrences, setOccurrences] = useState<HostOccurrence[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!sessionLoading && !isHost) router.replace("/register/host");
  }, [sessionLoading, isHost, router]);

  const load = useCallback(() => {
    Promise.all([api.myHostStatus(), api.hostOccurrences().catch(() => [])]).then(
      ([s, occ]) => {
        setStatus(s);
        setOccurrences(occ);
      },
      setError
    );
  }, []);

  useEffect(() => {
    if (isHost) load();
  }, [isHost, load]);

  usePollWhileFocused(isHost ? load : () => {}, POLL_MS);

  if (!isHost) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Host</span>
        <h1>My bookings</h1>
      </div>
      {status === null || occurrences === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : (
        <>
          <StatusBanner status={status} />
          {occurrences.length === 0 ? (
            <p className="small dim">No sessions booked yet.</p>
          ) : (
            occurrences.map((o, i) => (
              <div className="panel" style={{ marginBottom: "var(--s3)" }} key={i}>
                <div className="panel-b">
                  <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                    <b>
                      {o.day} {fmtDate(o.date)} &middot; {fmtHour(o.start)}&ndash;{fmtHour(o.end)}
                    </b>
                    <span className="small dim">{o.status}</span>
                  </div>
                  <p className="small dim" style={{ marginTop: 4 }}>
                    With: {o.roster.map((r) => r.learnerName).join(", ")}
                  </p>
                </div>
              </div>
            ))
          )}
        </>
      )}
    </>
  );
}
