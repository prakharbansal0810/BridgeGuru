"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type MessageReport } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";

// The human backstop for whatever the automated message content filter
// (lib/server/messaging/contentFilter.ts) misses — this screen is triage
// only (mark reviewed/dismissed); an admin who decides action is warranted
// suspends the account from the existing "manage accounts" screen, not
// from here.
export default function AdminReportsPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isAdmin = hasRole("admin");
  const [reports, setReports] = useState<MessageReport[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!sessionLoading && !isAdmin) router.replace("/auth");
  }, [sessionLoading, isAdmin, router]);

  const load = useCallback(() => {
    api.listReports("open").then(setReports, setError);
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function resolve(id: string, status: "reviewed" | "dismissed") {
    try {
      await api.resolveReport(id, status);
      load();
    } catch (err) {
      setRowErrors((m) => ({ ...m, [id]: err instanceof Error ? err.message : "Something went wrong." }));
    }
  }

  if (!isAdmin) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Admin</span>
        <h1>Reports</h1>
        {reports && (
          <p className="sub">
            {reports.length} open report{reports.length !== 1 ? "s" : ""}.
          </p>
        )}
      </div>
      {reports === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : reports.length === 0 ? (
        <p className="small dim">Nothing open.</p>
      ) : (
        reports.map((r) => (
          <div className="panel" style={{ marginBottom: "var(--s3)" }} key={r.id}>
            <div className="panel-b">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <b>
                  {r.reporter.displayName} reported {r.reported.displayName}
                </b>
                <span className="small dim">{fmtDate(r.createdAt)}</span>
              </div>
              <p className="small dim" style={{ marginTop: 4 }}>
                {r.reporter.email} &rarr; {r.reported.email}
              </p>
              <p className="small" style={{ marginTop: 8, whiteSpace: "pre-wrap" }}>
                {r.reason}
              </p>
              <p className="small dim" style={{ marginTop: 8 }}>
                <Link href={`/messages/${encodeURIComponent(r.reportedId)}`}>View conversation</Link>
              </p>
              <div className="row" style={{ gap: 8, marginTop: "var(--s3)" }}>
                <button className="btn btn-q btn-sm" onClick={() => resolve(r.id, "dismissed")}>
                  Dismiss
                </button>
                <button className="btn btn-p btn-sm" onClick={() => resolve(r.id, "reviewed")}>
                  Mark reviewed
                </button>
              </div>
              {rowErrors[r.id] && (
                <div style={{ marginTop: 8 }}>
                  <p className="small" style={{ color: "var(--warn)" }}>
                    {rowErrors[r.id]}
                  </p>
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
