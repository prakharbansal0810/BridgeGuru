"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type AdminUser } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useSession } from "@/lib/session";

// Admin "manage accounts" screen: search, then suspend/reactivate. No
// user-listing UI existed at all before this — an admin's only account-
// level lever was approving/rejecting applications.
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

  async function toggleStatus(u: AdminUser) {
    const next = u.status === "active" ? "suspended" : "active";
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
              </div>
              <p className="small dim" style={{ marginTop: 4 }}>
                {u.email ?? u.phone ?? u.username} &middot; joined {fmtDate(u.createdAt)}
              </p>
              {rowError[u.id] && (
                <p className="small" style={{ color: "var(--warn)", marginTop: 4 }}>
                  {rowError[u.id]}
                </p>
              )}
              {!u.roles.includes("admin") && (
                <button
                  className="btn btn-q btn-sm"
                  style={{ marginTop: 6 }}
                  disabled={rowBusy[u.id]}
                  onClick={() => toggleStatus(u)}
                >
                  {u.status === "active" ? "Suspend" : "Reactivate"}
                </button>
              )}
            </div>
          </div>
        ))
      )}
    </>
  );
}
