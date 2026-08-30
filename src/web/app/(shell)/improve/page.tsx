"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type WeaknessProfile } from "@/lib/api";
import { useSession } from "@/lib/session";

const PILLAR_LABEL: Record<"declarer" | "defence", string> = { declarer: "Declarer play", defence: "Defence" };

export default function ImprovePage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [profile, setProfile] = useState<WeaknessProfile | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const fetchProfile = useCallback(
    () => api.weaknessProfile().then((next) => { setProfile(next); setError(null); }, setError),
    [],
  );
  const refresh = useCallback(() => {
    setBusy(true);
    fetchProfile().finally(() => setBusy(false));
  }, [fetchProfile]);

  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void fetchProfile(); }, [hasRole, fetchProfile]);

  if (!hasRole("learner")) return null;
  if (error && !profile) return <ErrorPanel error={error} />;
  if (!profile) return <p className="small dim">Measuring your game against double-dummy…</p>;

  const { cardPlay, bidding, focus, drills } = profile;
  const nothingYet = cardPlay.dealsAnalysed === 0 && bidding.attempts === 0;

  return (
    <>
      <div className="phead">
        <span className="lab">My game</span>
        <h1>Where you bleed tricks</h1>
        <p className="sub">
          Every card you have played in a placement deal, scored against the double-dummy best. This is your own
          error pattern — not a score — built to tell you exactly what to work on next.
        </p>
      </div>

      {nothingYet ? (
        <div className="panel panel-b">
          <p>No completed deals to analyse yet.</p>
          <p className="small dim">Play a placement deal and your mistakes will be broken down here by theme.</p>
          <p><Link className="btn btn-p" href="/learner-quiz">Play a placement deal →</Link></p>
        </div>
      ) : (
        <div className="improve-layout">
          <section className="panel panel-b improve-headline">
            <div className="improve-stat"><b>{cardPlay.totalTricksBled}</b><span>tricks bled to double-dummy</span></div>
            <div className="improve-stat"><b>{cardPlay.totalMistakes}</b><span>sub-optimal card{cardPlay.totalMistakes === 1 ? "" : "s"}</span></div>
            <div className="improve-stat"><b>{cardPlay.dealsAnalysed}</b><span>deal{cardPlay.dealsAnalysed === 1 ? "" : "s"} analysed</span></div>
            <div className="improve-stat"><b>{bidding.reviews}</b><span>bidding call{bidding.reviews === 1 ? "" : "s"} to review</span></div>
            <button className="btn btn-q btn-sm" disabled={busy} onClick={refresh}>{busy ? "Refreshing…" : "Refresh"}</button>
            <p className="small dim improve-pending">
              From {cardPlay.bySource.placement} placement · {cardPlay.bySource.defence} defence · {cardPlay.bySource.practice} practice deal{cardPlay.bySource.placement + cardPlay.bySource.defence + cardPlay.bySource.practice === 1 ? "" : "s"}.
              {cardPlay.dealsPending > 0 && ` ${cardPlay.dealsPending} older deal${cardPlay.dealsPending === 1 ? "" : "s"} not analysed yet — refresh to work through them.`}
            </p>
          </section>

          {drills.length > 0 && (
            <section className="improve-drills">
              <span className="lab">Drill your weak spots — replay the exact hands you slipped on</span>
              {drills.map((drill, index) => (
                <div key={index} className="panel panel-b improve-drill">
                  <h3>{drill.label}</h3>
                  <p className="small">
                    Trick {drill.trickNumber}: you played {drill.cardPlayed}
                    {drill.betterCards ? <>, {drill.betterCards} was the play</> : null} — {drill.tricksLost} trick{drill.tricksLost === 1 ? "" : "s"}.
                  </p>
                  <p className="small dim">{drill.coaching}</p>
                  <Link className="btn btn-p btn-sm" href={drill.href}>{drill.actionLabel} →</Link>
                </div>
              ))}
            </section>
          )}

          {focus.length > 0 && (
            <section className="improve-focus">
              <span className="lab">Work on this next</span>
              {focus.map((item, index) => (
                <Link key={index} href={item.href} className="panel panel-b improve-focus-card">
                  <h3>{item.title}</h3>
                  <p className="small">{item.detail}</p>
                </Link>
              ))}
            </section>
          )}

          {cardPlay.themes.length > 0 && (
            <section className="panel panel-b">
              <span className="lab">Card-play themes</span>
              <ul className="improve-themes">
                {cardPlay.themes.map((theme) => (
                  <li key={theme.slug}>
                    <div className="improve-theme-head">
                      <strong>{theme.label}</strong>
                      <span className={`badge ${theme.pillar === "defence" ? "badge-a" : ""}`}>{PILLAR_LABEL[theme.pillar]}</span>
                    </div>
                    <p className="small">{theme.coaching}</p>
                    <p className="small dim improve-theme-stats">
                      {theme.tricksBled} trick{theme.tricksBled === 1 ? "" : "s"} · {theme.occurrences} time{theme.occurrences === 1 ? "" : "s"} · {theme.dealsAffected} deal{theme.dealsAffected === 1 ? "" : "s"}
                    </p>
                  </li>
                ))}
              </ul>
              {cardPlay.untaggedMistakes > 0 && (
                <p className="small dim">
                  {cardPlay.untaggedMistakes} other sub-optimal card{cardPlay.untaggedMistakes === 1 ? "" : "s"} did not fit a named theme — see the trick-by-trick replay on each deal result.
                </p>
              )}
            </section>
          )}

          {bidding.byConcept.length > 0 && (
            <section className="panel panel-b">
              <span className="lab">Bidding, by concept</span>
              <ul className="improve-bidding">
                {bidding.byConcept.map((concept) => (
                  <li key={concept.conceptVersionId}>
                    <span>{concept.title}</span>
                    <span className="small dim">{concept.reviews} review{concept.reviews === 1 ? "" : "s"} / {concept.attempts} call{concept.attempts === 1 ? "" : "s"}</span>
                  </li>
                ))}
              </ul>
              <p><Link className="btn btn-q btn-sm" href="/bidding-practice">Practise bidding decisions →</Link></p>
            </section>
          )}
        </div>
      )}
    </>
  );
}
