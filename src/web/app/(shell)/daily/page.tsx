"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type DailyLanding, type DailyPlayState, type DailyResult } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, SeatLegend, pairOf, type DealTableView } from "../learner-quiz/_shared";

function flat(state: DailyPlayState) {
  return [...(state.tricks || []).flatMap((t) => t.cards), ...(state.currentTrick || [])];
}

function ResultCard({ r, onCopy, copied }: { r: DailyResult; onCopy: () => void; copied: boolean }) {
  const atPar = r.tricksMade >= r.parTricks;
  const verdict =
    r.tricksMade === r.parTricks && r.parTricks >= r.target
      ? "Double-dummy perfect, contract made. Nobody plays it better than that."
      : r.tricksMade >= r.parTricks
        ? r.parTricks >= r.target
          ? "You made it — and matched the double-dummy best."
          : "You matched the double-dummy best. This contract can't be made against perfect defence."
        : r.tricksMade >= r.target
          ? "Contract made. A trick or two were still there against the defence."
          : "The par line is worth replaying in your head.";
  return (
    <>
      <div className="phead">
        <span className="lab">Deal of the day · done</span>
        <h1>{r.outcome}</h1>
        <p className="sub">
          {r.contract} — you needed {r.target} to make it.{" "}
          {r.beatPct !== null
            ? <>You beat <b>{r.beatPct}%</b> of the {r.playersToday} players who held your cards.</>
            : <>You&apos;re first to finish today — check back later to see how you compare.</>}
        </p>
      </div>

      <section className="panel panel-b daily-scorebar">
        <div className="daily-bar" aria-hidden>
          {Array.from({ length: 13 }, (_, i) => (
            <span
              key={i}
              className={
                i < r.tricksMade ? (i < r.parTricks ? "on" : "over") : i < r.parTricks ? "par" : "miss"
              }
            />
          ))}
        </div>
        <p className="small dim">
          <span className="daily-key on" /> your tricks &nbsp;
          <span className="daily-key par" /> par you didn&apos;t reach
        </p>
        <p className={`daily-verdict ${atPar ? "ok" : ""}`}>{verdict}</p>
      </section>

      <section className="panel panel-b">
        <span className="lab">Share your result</span>
        <pre className="daily-share">{r.shareText}</pre>
        <button className="btn btn-p btn-sm" onClick={onCopy}>{copied ? "Copied ✓" : "Copy result"}</button>
      </section>

      <p className="small dim">
        {r.streak > 1 ? `🔥 ${r.streak}-day streak — ` : ""}A new deal drops every day at midnight UTC.
      </p>
    </>
  );
}

export default function DailyPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [landing, setLanding] = useState<DailyLanding | null>(null);
  const [state, setState] = useState<DailyPlayState | null>(null);
  const [result, setResult] = useState<DailyResult | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

  const authed = hasRole("learner") || hasRole("instructor");
  const loadLanding = useCallback(() => api.daily().then((l) => { setLanding(l); setState(l.attempt); }, setError), []);

  useEffect(() => { if (!loading && !authed) router.replace("/auth"); }, [authed, loading, router]);
  useEffect(() => { if (authed) void loadLanding(); }, [authed, loadLanding]);
  useEffect(() => {
    if (state?.status === "complete" && !result) api.dailyResult().then(setResult, setError);
  }, [state?.status, result]);

  const start = useCallback(() => {
    setBusy(true);
    setError(null);
    api.startDaily().then(setState, setError).finally(() => setBusy(false));
  }, []);
  const play = useCallback((seat: "N" | "S", card: BridgeCard) => {
    if (busy) return;
    setBusy(true);
    api.playDaily(seat, card).then(setState, setError).finally(() => setBusy(false));
  }, [busy]);
  const copy = useCallback(() => {
    if (result) navigator.clipboard?.writeText(result.shareText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
  }, [result]);

  if (!authed) return null;
  if (error && !landing) return <ErrorPanel error={error} />;
  if (!landing) return <p className="small dim">Loading today&apos;s deal…</p>;

  // ---- result ----
  if (state?.status === "complete") {
    if (!result) return <p className="small dim">Scoring your play…</p>;
    return <ResultCard r={result} onCopy={copy} copied={copied} />;
  }

  // ---- landing ----
  if (!state) {
    return (
      <>
        <div className="phead">
          <span className="lab">Deal of the day</span>
          <h1>One hand. Everyone. Today.</h1>
          <p className="sub">
            The same deal for every player today — {landing.contract}. Play it as declarer, then see how your
            tricks stack up against double-dummy and against everyone who held your cards.
          </p>
        </div>
        {error ? <ErrorPanel error={error} /> : null}
        <section className="panel panel-b daily-landing">
          <div className="daily-stat"><b>{landing.streak}</b><span>day streak</span></div>
          <div className="daily-stat"><b>{landing.playersToday}</b><span>played today</span></div>
          <div className="daily-stat daily-contract"><b>{landing.contract}</b><span>today&apos;s contract</span></div>
          <button className="btn btn-p" disabled={busy} onClick={start}>{busy ? "Dealing…" : "Play today's deal →"}</button>
        </section>
        <p className="small dim">You sit South and declare. East–West are played by the table bot. One attempt per day.</p>
      </>
    );
  }

  // ---- playing ----
  const plays = flat(state);
  const remaining = (seat: BridgeSeat) => 13 - plays.filter((p) => p.seat === seat).length;
  const view: DealTableView = {
    hands: { N: state.dummy, S: state.yourHand },
    currentTrick: state.currentTrick,
    remaining: { E: remaining("E"), W: remaining("W") },
    activeSeat: state.turn,
    centreLabel: state.currentTrick.length ? undefined : `Trick ${state.tricksPlayed + 1}`,
    nsWon: state.nsWon,
    ewWon: state.ewWon,
  };
  const legal = new Set(state.legalCardKeys);

  return (
    <>
      <div className="phead">
        <span className="lab">Deal of the day · {landing.date}</span>
        <h1>Make it if you can</h1>
      </div>
      <div className="deal-status">
        <span className="badge badge-k">{state.contract}</span>
        <span className="small muted">N/S {state.nsWon} · E/W {state.ewWon} · trick {state.tricksPlayed + 1} of 13</span>
        <span className="small"><b>Par is {state.parTricks}</b> · {state.turn ? `your turn (${state.turn === "N" ? "dummy" : "South"})` : "bots playing"}</span>
      </div>
      <SeatLegend labels={{ N: "North · Dummy", E: "East · Bot", S: "South · You", W: "West · Bot" }} />
      <DealTable view={view} onPlay={play} legalCardKeys={legal} busy={busy} seatLabels={{ N: "North · Dummy", E: "East · Bot", S: "South · You", W: "West · Bot" }} />
      <p className="small dim">
        {pairOf(state.turn ?? "S") === "S" ? "" : ""}Play South and dummy. Your result is compared with everyone who plays this deal today.
      </p>
    </>
  );
}
