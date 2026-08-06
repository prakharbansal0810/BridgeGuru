"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type VerificationApplication } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";

// Ported from src/frontend/screens/admin.html.
export default function AdminQueuePage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isAdmin = hasRole("admin");
  const [apps, setApps] = useState<VerificationApplication[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!sessionLoading && !isAdmin) router.replace("/auth");
  }, [sessionLoading, isAdmin, router]);

  const load = useCallback(() => {
    api.pendingApplications().then(setApps, setError);
  }, []);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function approve(id: string) {
    try {
      await api.approveApplication(id);
      load();
    } catch (err) {
      setRowErrors((m) => ({ ...m, [id]: err instanceof Error ? err.message : "Something went wrong." }));
    }
  }

  async function reject(id: string) {
    const reason = prompt("Reason for rejecting?");
    if (!reason) return;
    try {
      await api.rejectApplication(id, reason);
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
        <h1>Verification queue</h1>
        {apps && (
          <p className="sub">
            {apps.length} application{apps.length !== 1 ? "s" : ""} awaiting review.
          </p>
        )}
      </div>
      {apps === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : apps.length === 0 ? (
        <p className="small dim">Nothing pending.</p>
      ) : (
        apps.map((a) => (
          <div className="panel" style={{ marginBottom: "var(--s3)" }} key={a.id}>
            <div className="panel-b">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <b>
                  {a.applicant?.displayName} &middot; {a.kind}
                </b>
                <span className="small dim">{fmtDate(a.createdAt)}</span>
              </div>
              <p className="small dim" style={{ marginTop: 4 }}>
                {a.applicant?.email || a.applicant?.phone || ""}
              </p>
              <p className="small" style={{ marginTop: 8 }}>
                {a.draftData.city || ""} &middot; {a.draftData.bio || ""}
              </p>
              <p className="small dim" style={{ marginTop: 4 }}>
                Evidence: {a.evidence}
              </p>
              <div className="row" style={{ gap: 8, marginTop: "var(--s3)" }}>
                <button className="btn btn-p btn-sm" onClick={() => approve(a.id)}>
                  Approve
                </button>
                <button className="btn btn-q btn-sm" onClick={() => reject(a.id)}>
                  Reject
                </button>
              </div>
              {rowErrors[a.id] && (
                <div style={{ marginTop: 8 }}>
                  <p className="small" style={{ color: "var(--warn)" }}>
                    {rowErrors[a.id]}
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
