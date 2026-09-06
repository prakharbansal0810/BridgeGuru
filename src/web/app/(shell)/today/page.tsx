"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type DailyLoop } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

function resetsIn(iso: string): string {
  const ms = new Date(iso).getTime() - Date.now();
  if (ms <= 0) return "soon";
  const days = Math.floor(ms / 86400000);
  if (days >= 1) return `${days}d`;
  return `${Math.floor(ms / 3600000)}h`;
}

export default function TodayPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [loop, setLoop] = useState<DailyLoop | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => api.today().then(setLoop, setError), []);
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void load(); }, [hasRole, load]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Today" />;

  const done = loop ? loop.surfaces.filter((s) => s.doneToday).length : 0;

  return (
    <>
      <div className="phead">
        <span className="lab">Today</span>
        <h1>{loop?.loopComplete ? "Loop complete — nice." : "Your five-minute Bridge loop"}</h1>
        <p className="sub">Play a deal, review what is due and sharpen one quick decision. A caught-up activity already counts.</p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!loop ? (
        <p className="small dim">Loading…</p>
      ) : (
        <>
          <section className="panel panel-b today-summary">
            <div className="today-stat"><b>{done}/3</b><span>done today</span></div>
            <div className="today-stat"><b>{loop.loopStreak}</b><span>day loop streak</span></div>
            <div className="today-stat"><b>{loop.seasonPoints}</b><span>ladder points</span></div>
            {loop.ladder.rank && (
              <div className="today-stat"><b>#{loop.ladder.rank}</b><span>of {loop.ladder.total} this week</span></div>
            )}
          </section>

          <div className="today-surfaces">
            {loop.surfaces.map((s) => (
              <section key={s.key} className={`panel panel-b today-card${s.doneToday ? " is-done" : ""}`}>
                <div className="today-card-head">
                  <span className="today-check" aria-hidden>{s.doneToday ? "✓" : ""}</span>
                  <span className="lab">{s.label}</span>
                </div>
                <p className="small">{s.detail}</p>
                <Link className={`btn btn-sm ${s.doneToday ? "btn-q" : "btn-p"}`} href={s.href}>{s.cta}</Link>
              </section>
            ))}
          </div>

          <section className="panel panel-b">
            <div className="spread">
              <span className="lab">This week&rsquo;s ladder</span>
              <span className="small dim">resets in {resetsIn(loop.ladder.resetsOn)}</span>
            </div>
            {loop.ladder.top.length === 0 ? (
              <p className="small dim">No one has scored yet this week. Do your loop and you&rsquo;ll be first.</p>
            ) : (
              <ol className="today-ladder">
                {loop.ladder.top.map((e) => (
                  <li key={e.rank} className={e.you ? "is-you" : ""}>
                    <span className="today-rank">{e.rank}</span>
                    <span className="today-name">{e.name}{e.you ? " (you)" : ""}</span>
                    <span className="today-pts">{e.points}</span>
                  </li>
                ))}
                {loop.ladder.rank && loop.ladder.rank > loop.ladder.top.length && (
                  <li className="is-you today-ladder-me">
                    <span className="today-rank">{loop.ladder.rank}</span>
                    <span className="today-name">You</span>
                    <span className="today-pts">{loop.seasonPoints}</span>
                  </li>
                )}
              </ol>
            )}
            <details className="today-points"><summary>How ladder points work</summary><p className="small dim today-ladder-note">Deal of the day 12 (+4 beating par) · each principle reviewed 2 · speed drill 1 per 25. Adult learners are listed; younger players see their own rank privately.</p></details>
          </section>
        </>
      )}
    </>
  );
}
