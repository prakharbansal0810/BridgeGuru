"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeSeat, type BridgeCard, type DailyDealAnalysis, type DailyLanding, type DailyPlayState, type DailyResult, type GuestDailyState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, ReplayAnalysis, SeatLegend, pairOf, usePacedDeal, type DealTableView, type PacedReveal } from "../learner-quiz/_shared";

const SEAT_LABELS = { N: "North · Dummy", E: "East · Bot", S: "South · You", W: "West · Bot" } as const;

function ScoreBar({ made, par }: { made: number; par: number }) {
  return (
    <div className="daily-bar" aria-hidden>
      {Array.from({ length: 13 }, (_, i) => (
        <span key={i} className={i < made ? (i < par ? "on" : "over") : i < par ? "par" : "miss"} />
      ))}
    </div>
  );
}

function PlayView({
  state,
  date,
  busy,
  onPlay,
  reveal,
}: {
  state: DailyPlayState;
  date: string;
  busy: boolean;
  onPlay: (seat: "N" | "S", card: BridgeCard) => void;
  reveal: PacedReveal | null;
}) {
  // While a paced reveal is running it drives the arena and counts; the
  // raw state still owns the hands (yours only changes when you act).
  const dispTricks = reveal ? reveal.tricks : state.tricks;
  const dispCurrent = reveal ? reveal.currentTrick : state.currentTrick;
  const plays = [...dispTricks.flatMap((t) => t.cards), ...dispCurrent];
  const remaining = (seat: BridgeSeat) => 13 - plays.filter((p) => p.seat === seat).length;
  const nsWon = reveal ? dispTricks.filter((t) => t.winner && pairOf(t.winner) === "S").length : state.nsWon;
  const ewWon = reveal ? dispTricks.length - nsWon : state.ewWon;
  // Hide any card that's already on the table mid-reveal from its owner's hand row.
  const inFlight = new Set(reveal ? reveal.currentTrick.slice(state.currentTrick.length).map((p) => `${p.card.suit}${p.card.rank}`) : []);
  const hand = (cards: BridgeCard[]) => cards.filter((c) => !inFlight.has(`${c.suit}${c.rank}`));
  const view: DealTableView = {
    hands: { N: hand(state.dummy), S: hand(state.yourHand) },
    currentTrick: dispCurrent,
    remaining: { E: remaining("E"), W: remaining("W") },
    activeSeat: reveal ? reveal.activeSeat : state.turn,
    collecting: reveal?.collecting ?? null,
    centreLabel: dispCurrent.length ? undefined : `Trick ${dispTricks.length + 1}`,
    nsWon,
    ewWon,
  };
  return (
    <>
      <div className="phead">
        <span className="lab">Deal of the day · {date}</span>
        <h1>Make it if you can</h1>
      </div>
      <div className="deal-status">
        <span className="badge badge-k">{state.contract}</span>
        <span className="small muted">N/S {nsWon} · E/W {ewWon} · trick {dispTricks.length + 1} of 13</span>
        <span className="small"><b>Par is {state.parTricks}</b> · {reveal ? "West / East playing" : state.turn ? `your turn (${state.turn === "N" ? "dummy" : "South"})` : "bots playing"}</span>
      </div>
      <SeatLegend labels={SEAT_LABELS} />
      <DealTable view={view} onPlay={(seat, card) => onPlay(seat as "N" | "S", card)} legalCardKeys={new Set(state.legalCardKeys)} busy={busy} seatLabels={SEAT_LABELS} />
      <p className="small dim">Play South and dummy. East–West are played by the table bot.</p>
    </>
  );
}

// ---- authed result ----
function WalkThrough() {
  const [data, setData] = useState<DailyDealAnalysis | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (data) {
    return (
      <section className="panel panel-b">
        <span className="lab">Walk through this deal</span>
        <ReplayAnalysis tricks={data.tricks} analysis={data.analysis} contract={data.contract} hands={data.hands as Record<BridgeSeat, BridgeCard[]>} />
      </section>
    );
  }
  return (
    <section className="panel panel-b">
      <span className="lab">Walk through this deal</span>
      <p className="small muted" style={{ marginTop: "var(--s2)" }}>Step through the hand trick by trick and see the double-dummy-best play at every point.</p>
      {error && <p className="feedback">{error}</p>}
      <button
        className="btn btn-p"
        style={{ marginTop: "var(--s3)" }}
        disabled={busy}
        onClick={() => {
          setBusy(true);
          setError(null);
          api.dailyAnalysis().then(setData, (e) => setError(e instanceof Error ? e.message : "Couldn't load the walk-through.")).finally(() => setBusy(false));
        }}
      >
        {busy ? "Loading…" : "Walk through this deal"}
      </button>
    </section>
  );
}

function ResultCard({ r, onCopy, copied }: { r: DailyResult; onCopy: () => void; copied: boolean }) {
  const atPar = r.tricksMade >= r.parTricks;
  const verdict =
    r.tricksMade === r.parTricks && r.parTricks >= r.target ? "Double-dummy perfect, contract made. Nobody plays it better than that."
    : r.tricksMade >= r.parTricks ? (r.parTricks >= r.target ? "You made it, and matched the double-dummy best." : "You matched the double-dummy best. This contract can't be made against perfect defence.")
    : r.tricksMade >= r.target ? "Contract made. A trick or two were still there against the defence."
    : "The par line is worth replaying in your head.";
  return (
    <>
      <div className="phead">
        <span className="lab">Deal of the day · done</span>
        <h1>{r.outcome}</h1>
        <p className="sub">
          {r.contract}, you needed {r.target} to make it.{" "}
          {r.beatPct !== null
            ? <>You beat <b>{r.beatPct}%</b> of the {r.playersToday} players who held your cards.</>
            : <>You&apos;re first to finish today, check back later to see how you compare.</>}
        </p>
      </div>
      <section className="panel panel-b daily-scorebar">
        <ScoreBar made={r.tricksMade} par={r.parTricks} />
        <p className="small dim"><span className="daily-key on" /> your tricks &nbsp;<span className="daily-key par" /> par you didn&apos;t reach</p>
        <p className={`daily-verdict ${atPar ? "ok" : ""}`}>{verdict}</p>
      </section>
      <WalkThrough />
      <section className="panel panel-b">
        <span className="lab">Share your result</span>
        <pre className="daily-share">{r.shareText}</pre>
        <button className="btn btn-p btn-sm" onClick={onCopy}>{copied ? "Copied ✓" : "Copy result"}</button>
      </section>
      <p className="small dim">
        {r.streak > 1 ? `🔥 ${r.streak}-day streak, ` : ""}A new deal drops every day at midnight UTC.
      </p>
    </>
  );
}

// ---- guest result ----
function GuestResult({ s, onCopy, copied }: { s: GuestDailyState; onCopy: () => void; copied: boolean }) {
  const made = s.tricksMade ?? 0;
  return (
    <>
      <div className="phead">
        <span className="lab">Deal of the day · done</span>
        <h1>{s.outcome}</h1>
        <p className="sub">{s.contract}, you needed {s.target} to make it.</p>
      </div>
      <section className="panel panel-b daily-scorebar">
        <ScoreBar made={made} par={s.parTricks} />
        <p className="small dim"><span className="daily-key on" /> your tricks &nbsp;<span className="daily-key par" /> par you didn&apos;t reach</p>
      </section>
      <section className="panel panel-b daily-guest-cta">
        <h3>Sign in to keep this going</h3>
        <p className="small">
          Save a daily streak, see how your result compares with everyone who held your cards, and get your whole
          game scored against double-dummy.
        </p>
        <div className="btn-row">
          <Link className="btn btn-p" href="/register/learner">Create an account</Link>
          <Link className="btn btn-q" href="/auth">Sign in</Link>
        </div>
      </section>
      <section className="panel panel-b">
        <span className="lab">Share your result</span>
        <pre className="daily-share">{s.shareText}</pre>
        <button className="btn btn-p btn-sm" onClick={onCopy}>{copied ? "Copied ✓" : "Copy result"}</button>
      </section>
    </>
  );
}

export default function DailyPage() {
  const { hasRole, loading } = useSession();
  const authed = hasRole("learner") || hasRole("instructor");

  const [landing, setLanding] = useState<DailyLanding | null>(null);
  const [state, setState] = useState<DailyPlayState | null>(null);
  const [result, setResult] = useState<DailyResult | null>(null);
  const [guest, setGuest] = useState<GuestDailyState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [startBusy, setStartBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const paced = usePacedDeal();
  const busy = startBusy || paced.busy;

  const loadLanding = useCallback(() => api.daily().then((l) => { setLanding(l); setState(l.attempt); }, setError), []);
  const loadGuest = useCallback(() => api.guestDaily().then((g) => setGuest(g.state), setError), []);

  useEffect(() => {
    if (loading) return;
    if (authed) void loadLanding();
    else void loadGuest();
  }, [authed, loading, loadLanding, loadGuest]);

  useEffect(() => {
    if (authed && state?.status === "complete" && !result) api.dailyResult().then(setResult, setError);
  }, [authed, state?.status, result]);

  const start = useCallback(() => {
    setStartBusy(true); setError(null);
    api.startDaily().then(setState, setError).finally(() => setStartBusy(false));
  }, []);
  const play = useCallback((seat: "N" | "S", card: BridgeCard) => {
    if (busy || !state) return;
    setError(null);
    void paced.runMove({ tricks: state.tricks, currentTrick: state.currentTrick }, () => api.playDaily(seat, card), setState, setError);
  }, [busy, state, paced]);
  const playGuest = useCallback((seat: "N" | "S", card: BridgeCard) => {
    if (busy || !guest) return;
    setError(null);
    void paced.runMove({ tricks: guest.tricks, currentTrick: guest.currentTrick }, () => api.playGuestDaily(guest.playLog, seat, card), setGuest, setError);
  }, [busy, guest, paced]);

  const shareText = useMemo(() => result?.shareText ?? guest?.shareText ?? "", [result, guest]);
  const copy = useCallback(() => {
    if (shareText) navigator.clipboard?.writeText(shareText).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }, () => {});
  }, [shareText]);

  if (loading) return <p className="small dim">Loading today&apos;s deal…</p>;

  // ---- guest ----
  if (!authed) {
    if (error && !guest) return <ErrorPanel error={error} />;
    if (!guest) return <p className="small dim">Loading today&apos;s deal…</p>;
    if (guest.status === "complete") return <GuestResult s={guest} onCopy={copy} copied={copied} />;
    return (
      <>
        {error ? <ErrorPanel error={error} /> : null}
        <p className="small dim daily-guest-banner">
          Playing as a guest, <Link href="/auth">sign in</Link> to save a streak and see how you compare.
        </p>
        <PlayView state={guest} date={guest.date} busy={busy} onPlay={playGuest} reveal={paced.reveal} />
      </>
    );
  }

  // ---- authed ----
  if (error && !landing) return <ErrorPanel error={error} />;
  if (!landing) return <p className="small dim">Loading today&apos;s deal…</p>;

  if (state?.status === "complete") {
    if (!result) return <p className="small dim">Scoring your play…</p>;
    return <ResultCard r={result} onCopy={copy} copied={copied} />;
  }

  if (!state) {
    return (
      <>
        <div className="phead">
          <span className="lab">Deal of the day</span>
          <h1>One hand. Everyone. Today.</h1>
          <p className="sub">The same deal for everyone. Play it as declarer and see how you compare.</p>
        </div>
        {error ? <ErrorPanel error={error} /> : null}
        <section className="lx-daily">
          <div className="lx-daily-table" aria-hidden>
            <span className="lx-seat is-n">N</span>
            <span className="lx-seat is-e">E</span>
            <span className="lx-seat is-s">You</span>
            <span className="lx-seat is-w">W</span>
            <div className="lx-daily-contract">
              <b>{landing.contract.split(" by ")[0]}</b>
              <span>{landing.contract.includes(" by ") ? `by ${landing.contract.split(" by ")[1]}` : ""}</span>
            </div>
          </div>
          <div className="lx-daily-side">
            <div className="lx-score">
              <div><b>{landing.streak}</b><span>day streak</span></div>
              <div><b>{landing.playersToday}</b><span>played today</span></div>
            </div>
            <button className="btn btn-p lx-big" disabled={busy} onClick={start}>{busy ? "Dealing…" : "Play today's deal"}</button>
            <p className="small dim">You sit South. One try a day.</p>
          </div>
        </section>
      </>
    );
  }

  return <PlayView state={state} date={landing.date} busy={busy} onPlay={play} reveal={paced.reveal} />;
}
