"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { SuitIcon, isRedSuit } from "@/components/SuitIcon";
import type { Suit } from "@/lib/learnerNav";
import { api, type DailyLoop } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

const SUIT_FOR: Record<string, Suit> = { daily: "S", curriculum: "D", rush: "C" };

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
        <h1>{loop?.loopComplete ? "Loop complete, nice." : "Your five-minute Bridge loop"}</h1>
        <p className="sub">A deal, a review and a quick decision.</p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!loop ? (
        <p className="small dim">Loading…</p>
      ) : (
        <>
          <section className="lx-score" aria-label="Your numbers">
            <div><b>{done}/3</b><span>done today</span></div>
            <div><b>{loop.loopStreak}</b><span>day streak</span></div>
            <div><b>{loop.seasonPoints}</b><span>points</span></div>
            {loop.ladder.rank && <div><b>#{loop.ladder.rank}</b><span>of {loop.ladder.total}</span></div>}
          </section>

          <div className="lx-hand-cards">
            {loop.surfaces.map((s, n) => {
              const suit = SUIT_FOR[s.key] ?? "S";
              return (
                <article key={s.key} className={`lx-play-card${isRedSuit(suit) ? " is-red" : ""}${s.doneToday ? " is-done" : ""}`} style={{ ["--n" as string]: n }}>
                  <SuitIcon suit={suit} className="lx-play-index" />
                  <SuitIcon suit={suit} className="lx-play-pip" />
                  <h3>{s.label}</h3>
                  <p>{s.detail}</p>
                  <Link className={`btn btn-sm ${s.doneToday ? "btn-q" : "btn-p"}`} href={s.href}>{s.doneToday ? "Done" : s.cta}</Link>
                </article>
              );
            })}
          </div>

          <section className="lx-board">
            <div className="spread">
              <h3>This week</h3>
              <span className="small dim">resets in {resetsIn(loop.ladder.resetsOn)}</span>
            </div>
            {loop.ladder.top.length === 0 ? (
              <p className="small dim">No scores yet. Be the first.</p>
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
            <details className="today-points"><summary>How points work</summary><p className="small dim today-ladder-note">Deal of the day 12, plus 4 for beating par. Each principle reviewed 2. Speed drill 1 per 25.</p></details>
          </section>
        </>
      )}
    </>
  );
}
