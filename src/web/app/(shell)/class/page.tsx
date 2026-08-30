"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type ClassDashboard } from "@/lib/api";
import { useSession } from "@/lib/session";

function ago(iso: string | null): string {
  if (!iso) return "—";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

export default function ClassPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [data, setData] = useState<ClassDashboard | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => api.classDashboard().then(setData, setError), []);
  useEffect(() => { if (!loading && !hasRole("instructor")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("instructor")) void load(); }, [hasRole, load]);

  if (!hasRole("instructor")) return null;

  return (
    <>
      <div className="phead">
        <span className="lab">Class</span>
        <h1>Your students, at a glance</h1>
        <p className="sub">Curriculum progress, rush bests and last activity for every active student. Open one for the full weakness profile and to send a drill.</p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!data ? (
        <p className="small dim">Loading…</p>
      ) : data.students.length === 0 ? (
        <p className="small dim">No active students yet.</p>
      ) : (
        <div className="class-table-wrap">
          <table className="class-table">
            <thead>
              <tr>
                <th>Student</th>
                <th>Principles</th>
                <th>Due</th>
                <th>Rush best</th>
                <th>Drills</th>
                <th>Last active</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {data.students.map((s) => (
                <tr key={s.learnerId}>
                  <td>{s.name}</td>
                  <td>{s.principlesStarted}/{data.totalPrinciples} <span className="dim">({s.principlesKnown} known)</span></td>
                  <td>{s.reviewsDue > 0 ? <strong>{s.reviewsDue}</strong> : "0"}</td>
                  <td>{s.rushBest || "—"}</td>
                  <td>{s.drillsDone}/{s.drillsSent}</td>
                  <td>{ago(s.lastActive)}</td>
                  <td><Link className="btn btn-q btn-sm" href={`/instructor-cockpit?student=${s.learnerId}`}>Open</Link></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
