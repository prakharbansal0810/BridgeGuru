"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type AdminUser } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";

// Admin "manage accounts" screen: search, then suspend/deactivate/
// reactivate. No user-listing UI existed at all before this — an admin's
// only account-level lever was approving/rejecting applications.
//
// Suspend and deactivate are deliberately separate actions (both land on
// a non-"active" status, but a different one each — see setUserStatus's
// own doc comment): suspend is the punitive one (e.g. responding to a
// report), deactivate is closing an account on someone's behalf (the
// same effect as their own self-service deactivation). Reactivate is the
// one way back from either — a deactivated account is never a self-
// service toggle, only this screen.
export default function AdminUsersPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isAdmin = hasRole("admin");
  const [users, setUsers] = useState<AdminUser[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [query, setQuery] = useState("");
  const [rowBusy, setRowBusy] = useState<Record<string, boolean>>({});
  const [rowError, setRowError] = useState<Record<string, string>>({});

  const load = useCallback((q?: string) => {
    api.listUsers(q).then(setUsers, setError);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isAdmin) router.replace("/auth");
  }, [sessionLoading, isAdmin, router]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function verifyUser(u: AdminUser) {
    setRowBusy((m) => ({ ...m, [u.id]: true }));
    setRowError((m) => ({ ...m, [u.id]: "" }));
    try {
      await api.markUserVerified(u.id);
      setUsers((prev) => prev?.map((x) => (x.id === u.id ? { ...x, verified: true } : x)) ?? null);
    } catch (err) {
      setRowError((m) => ({ ...m, [u.id]: err instanceof Error ? err.message : "Something went wrong." }));
    } finally {
      setRowBusy((m) => ({ ...m, [u.id]: false }));
    }
  }

  async function changeStatus(u: AdminUser, next: "active" | "suspended" | "deactivated") {
    setRowBusy((m) => ({ ...m, [u.id]: true }));
    setRowError((m) => ({ ...m, [u.id]: "" }));
    try {
      await api.setUserStatus(u.id, next);
      setUsers((prev) => prev?.map((x) => (x.id === u.id ? { ...x, status: next } : x)) ?? null);
    } catch (err) {
      setRowError((m) => ({ ...m, [u.id]: err instanceof Error ? err.message : "Something went wrong." }));
    } finally {
      setRowBusy((m) => ({ ...m, [u.id]: false }));
    }
  }

  async function toggleAi(u: AdminUser) {
    const next = !u.aiContentEnabled;
    setRowBusy((m) => ({ ...m, [u.id]: true }));
    setRowError((m) => ({ ...m, [u.id]: "" }));
    try {
      await api.setInstructorAiAccess(u.id, next);
      setUsers((prev) => prev?.map((x) => (x.id === u.id ? { ...x, aiContentEnabled: next } : x)) ?? null);
    } catch (err) {
      setRowError((m) => ({ ...m, [u.id]: err instanceof Error ? err.message : "Something went wrong." }));
    } finally {
      setRowBusy((m) => ({ ...m, [u.id]: false }));
    }
  }

  if (!isAdmin) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Admin</span>
        <h1>Manage accounts</h1>
      </div>
      <div className="panel" style={{ marginBottom: "var(--s4)" }}>
        <div className="panel-b row" style={{ gap: "var(--s2)" }}>
          <input
            style={{ flex: 1 }}
            placeholder="Search by name, email, phone, or username"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={(e) => e.key === "Enter" && load(query.trim() || undefined)}
          />
          <button className="btn btn-q btn-sm" onClick={() => load(query.trim() || undefined)}>
            Search
          </button>
        </div>
      </div>
      {users === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : users.length === 0 ? (
        <p className="small dim">No accounts match.</p>
      ) : (
        users.map((u) => (
          <div className="panel" style={{ marginBottom: "var(--s3)" }} key={u.id}>
            <div className="panel-b">
              <div className="row" style={{ justifyContent: "space-between", flexWrap: "wrap" }}>
                <b>
                  {u.displayName} <span className="small dim">&middot; {u.roles.join(", ") || "no roles"}</span>
                </b>
                <span className={`badge ${u.status === "active" ? "badge-g" : "badge-w"}`}>{u.status}</span>
                {!u.verified && <span className="badge badge-w">unverified</span>}
              </div>
              <p className="small dim" style={{ marginTop: 4 }}>
                {u.email ?? u.phone ?? u.username} &middot; joined {fmtDate(u.createdAt)}
              </p>
              {rowError[u.id] && (
                <p className="small" style={{ color: "var(--warn)", marginTop: 4 }}>
                  {rowError[u.id]}
                </p>
              )}
              {!u.verified && (
                <div className="row" style={{ gap: 6, marginTop: 6 }}>
                  {/* Outbound email is a console stub on this deployment, so a
                      tester never receives their link and stays blocked from
                      booking. This vouches for them directly — see ADR-004. */}
                  <button className="btn btn-q btn-sm" disabled={rowBusy[u.id]} onClick={() => verifyUser(u)}>
                    Mark verified
                  </button>
                </div>
              )}
              {u.aiContentEnabled !== null && (
                <div className="row" style={{ gap: 6, marginTop: 6, alignItems: "center" }}>
                  <span className="small dim">AI content: <b>{u.aiContentEnabled ? "on" : "off"}</b></span>
                  <button className="btn btn-q btn-sm" disabled={rowBusy[u.id]} onClick={() => toggleAi(u)}>
                    {u.aiContentEnabled ? "Turn off" : "Turn on"}
                  </button>
                </div>
              )}
              {!u.roles.includes("admin") && (
                <div className="row" style={{ gap: 6, marginTop: 6 }}>
                  {u.status === "active" ? (
                    <>
                      <button className="btn btn-q btn-sm" disabled={rowBusy[u.id]} onClick={() => changeStatus(u, "suspended")}>
                        Suspend
                      </button>
                      <button className="btn btn-q btn-sm" disabled={rowBusy[u.id]} onClick={() => changeStatus(u, "deactivated")}>
                        Deactivate
                      </button>
                    </>
                  ) : (
                    <button className="btn btn-q btn-sm" disabled={rowBusy[u.id]} onClick={() => changeStatus(u, "active")}>
                      Reactivate
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
