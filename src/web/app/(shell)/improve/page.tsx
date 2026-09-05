"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type SkillRating, type WeaknessProfile } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

const PILLAR_LABEL: Record<"declarer" | "defence", string> = { declarer: "Declarer play", defence: "Defence" };

const RATING_TREND: Record<"improving" | "holding" | "slipping" | "new", string> = {
  improving: "↑ improving", holding: "→ steady", slipping: "↓ slipping", new: "· new",
};

const THEME_TREND_LABEL: Record<"improving" | "holding" | "slipping" | "too_new", string> = {
  improving: "Improving — fewer tricks lost to this lately",
  holding: "Not shifting yet",
  slipping: "Getting worse — losing more to this lately",
  too_new: "Too new to call",
};

export default function ImprovePage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [profile, setProfile] = useState<WeaknessProfile | null>(null);
  const [rating, setRating] = useState<SkillRating | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [drillBusy, setDrillBusy] = useState(false);

  const startGeneratedDrill = useCallback(
    async (d: NonNullable<WeaknessProfile["generatedDrill"]>) => {
      setDrillBusy(true);
      setError(null);
      try {
        if (d.learnerSeat === "W" || d.learnerSeat === "E") {
          const run = await api.startGeneratedDefenceDeal(d.theme, d.band);
          router.push(`/defence?resume=${run.attemptId}`);
        } else {
          const { assignmentId } = await api.startSelfDrill(d.theme, d.band);
          router.push(`/practice/${assignmentId}`);
        }
      } catch (reason) {
        setError(reason);
        setDrillBusy(false);
      }
    },
    [router],
  );

  const fetchProfile = useCallback(
    () => api.weaknessProfile().then((next) => { setProfile(next); setError(null); }, setError),
    [],
  );
  const refresh = useCallback(() => {
    setBusy(true);
    fetchProfile().finally(() => setBusy(false));
  }, [fetchProfile]);

  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void fetchProfile(); }, [hasRole, fetchProfile]);
  useEffect(() => { if (hasRole("learner")) api.skillRating().then(setRating, () => {}); }, [hasRole]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Weak spots" />;
  if (error && !profile) return <ErrorPanel error={error} />;
  if (!profile) return <p className="small dim">Measuring your game against double-dummy…</p>;

  const { cardPlay, bidding, focus, drills, trend, generatedDrill, coachDrills } = profile;
  const pendingCoachDrills = (coachDrills ?? []).filter((d) => d.status !== "completed");
  const TREND_LABEL: Record<typeof trend.direction, string> = {
    improving: "Trending down — you're bleeding fewer tricks lately.",
    holding: "Holding steady.",
    slipping: "Trending up — more tricks bled in recent deals.",
    not_enough_data: "Play a few more deals to see a trend.",
  };
  const trendMax = Math.max(1, ...trend.recent.map((r) => r.tricksBled));
  const nothingYet = cardPlay.dealsAnalysed === 0 && bidding.attempts === 0;
  const primaryCoachDrill = pendingCoachDrills[0];
  const primaryReplayDrill = drills[0];
  const primaryFocus = focus[0];

  return (
    <>
      <div className="phead">
        <span className="lab">My game</span>
        <h1>What to practise next</h1>
        <p className="sub">
          Start with one priority from your recent play. See why it matters, practise the decision, and open the
          detailed evidence when you want it. Your instructor lessons and guided path remain in <Link href="/progress">My progress</Link>.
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
          <section className="panel panel-b improve-priority">
            <span className="lab">Your next focus</span>
            {primaryCoachDrill ? <><h2>{primaryCoachDrill.title}</h2><p>{primaryCoachDrill.coachNote || "Your instructor selected this hand as the best next step for your game."}</p><Link className="btn btn-p" href={`/practice/${primaryCoachDrill.assignmentId}`}>Play your instructor&apos;s drill →</Link></>
              : generatedDrill ? <><h2>{generatedDrill.label}</h2><p>{generatedDrill.practising}. This fresh {generatedDrill.contract} hand is built around that decision.</p><button className="btn btn-p" disabled={drillBusy} onClick={() => void startGeneratedDrill(generatedDrill)}>{drillBusy ? "Dealing…" : "Play this hand →"}</button></>
              : primaryReplayDrill ? <><h2>{primaryReplayDrill.label}</h2><p>{primaryReplayDrill.coaching}</p><div className="improve-reminder"><strong>What happened</strong><span>On trick {primaryReplayDrill.trickNumber}, you played {primaryReplayDrill.cardPlayed}{primaryReplayDrill.betterCards ? <>; {primaryReplayDrill.betterCards} kept more tricks.</> : "."}</span></div><Link className="btn btn-p" href={primaryReplayDrill.href}>{primaryReplayDrill.actionLabel} →</Link></>
              : primaryFocus ? <><h2>{primaryFocus.title}</h2><p>{primaryFocus.detail}</p><Link className="btn btn-p" href={primaryFocus.href}>Practise this now →</Link></>
              : <><h2>Keep building your evidence</h2><p>Complete another deal so BridgeGuru can identify a reliable next focus.</p><Link className="btn btn-p" href="/daily">Play today&apos;s deal →</Link></>}
          </section>

          {focus.length > 1 && <section className="improve-secondary"><span className="lab">Keep these in mind</span><div>{focus.slice(1, 3).map((item, index) => <Link key={index} href={item.href} className="panel panel-b improve-focus-card"><h3>{item.title}</h3><p className="small">{item.detail}</p></Link>)}</div></section>}

          <details className="improve-pattern" open><summary><span><b>Your recent pattern</b><small>{cardPlay.dealsAnalysed} analysed deal{cardPlay.dealsAnalysed === 1 ? "" : "s"} · {bidding.reviews} bidding call{bidding.reviews === 1 ? "" : "s"} to review</small></span><span aria-hidden="true">+</span></summary><div className="improve-detail-body">
            <section className="improve-headline">
              <div className="improve-stat"><b>{cardPlay.totalTricksBled}</b><span>tricks below double-dummy</span></div>
              <div className="improve-stat"><b>{cardPlay.totalMistakes}</b><span>card decision{cardPlay.totalMistakes === 1 ? "" : "s"} to review</span></div>
              <div className="improve-stat"><b>{cardPlay.dealsAnalysed}</b><span>deal{cardPlay.dealsAnalysed === 1 ? "" : "s"} analysed</span></div>
              <div className="improve-stat"><b>{bidding.reviews}</b><span>bidding call{bidding.reviews === 1 ? "" : "s"} to review</span></div>
            </section>
            <p className="small dim">{TREND_LABEL[trend.direction]}</p>
          </div></details>

          <details className="improve-detail"><summary><span><b>Detailed evidence and rating</b><small>Every measurement, replay and recommendation used for this guidance</small></span><span aria-hidden="true">+</span></summary><div className="improve-detail-body">
          <section className="improve-source"><button className="btn btn-q btn-sm" disabled={busy} onClick={refresh}>{busy ? "Refreshing…" : "Refresh analysis"}</button><p className="small dim improve-pending">From {cardPlay.bySource.placement} placement · {cardPlay.bySource.defence} defence · {cardPlay.bySource.practice} practice deal{cardPlay.bySource.placement + cardPlay.bySource.defence + cardPlay.bySource.practice === 1 ? "" : "s"}.{cardPlay.dealsPending > 0 && ` ${cardPlay.dealsPending} older deal${cardPlay.dealsPending === 1 ? "" : "s"} not analysed yet — refresh to work through them.`}</p></section>

          {rating && rating.overall !== null && <section className="panel panel-b rating-card"><div className="rating-headline"><div><span className="rating-value">{rating.overall}</span><span className="rating-band">{rating.band}</span></div><p className="small dim">{rating.basis}</p></div><ul className="rating-pillars">{rating.pillars.map((p) => <li key={p.key}><div className="rating-pillar-head"><strong>{p.label}</strong><span className="rating-pillar-value">{p.value}</span><span className={`small rating-trend t-${p.trend}`}>{RATING_TREND[p.trend]}</span></div><p className="small dim">{p.note}</p></li>)}</ul></section>}

          {trend.recent.length >= 2 && <section className="panel panel-b"><span className="lab">Tricks below double-dummy, oldest to newest</span><div className="improve-trend">{trend.recent.map((r, index) => <div key={index} className="improve-trend-bar" title={`${r.tricksBled} trick${r.tricksBled === 1 ? "" : "s"} (${r.source})`}><span style={{ height: `${Math.round((r.tricksBled / trendMax) * 100)}%` }} /></div>)}</div><p className="small dim">{TREND_LABEL[trend.direction]}</p></section>}

          {pendingCoachDrills.length > 0 && (
            <section className="panel panel-b improve-generated" style={{ borderLeftColor: "var(--good)" }}>
              <span className="lab">From your instructor</span>
              {pendingCoachDrills.map((d) => (
                <div key={d.assignmentId} style={{ marginTop: "var(--s2)" }}>
                  <h3 style={{ margin: 0 }}>{d.title}</h3>
                  {d.coachNote && <p className="small">“{d.coachNote}”</p>}
                  <Link className="btn btn-p btn-sm" href={`/practice/${d.assignmentId}`} style={{ marginTop: "var(--s2)" }}>
                    Play this drill →
                  </Link>
                </div>
              ))}
            </section>
          )}

          {generatedDrill && (
            <section className="panel panel-b improve-generated">
              <span className="lab">A fresh hand, built for this weakness</span>
              <h3>{generatedDrill.title}</h3>
              <p className="small">
                {generatedDrill.label} · {generatedDrill.contract} · you practise {generatedDrill.practising}.
              </p>
              <p className="small dim">
                Difficulty <strong>{generatedDrill.difficulty.band}</strong> ({generatedDrill.difficulty.score}/5)
                {generatedDrill.difficulty.factors.length > 0 && <> — {generatedDrill.difficulty.factors.slice(0, 3).join(", ")}</>}.
                {" "}Generated just for you and it changes as this weakness does — never a replay of an old hand.
              </p>
              <button
                className="btn btn-p btn-sm"
                disabled={drillBusy}
                onClick={() => void startGeneratedDrill(generatedDrill)}
              >
                {drillBusy ? "Dealing…" : "Play this hand →"}
              </button>
            </section>
          )}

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
                    {theme.progress.series.length >= 3 && (
                      <div className="improve-theme-progress">
                        <div className="improve-theme-spark" aria-hidden>
                          {theme.progress.series.map((v, index) => {
                            const max = Math.max(1, ...theme.progress.series);
                            return (
                              <span key={index} className={v === 0 ? "is-clean" : ""} style={{ height: `${Math.round((v / max) * 100)}%` }} />
                            );
                          })}
                        </div>
                        <span className={`small dim improve-theme-dir dir-${theme.progress.direction}`}>
                          {THEME_TREND_LABEL[theme.progress.direction]}
                        </span>
                      </div>
                    )}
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
          </div></details>
        </div>
      )}
    </>
  );
}
