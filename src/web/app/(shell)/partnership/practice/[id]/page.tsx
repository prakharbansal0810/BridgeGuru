"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type PartnershipPracticeState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, SeatLegend, pairOf, usePacedDeal, type DealTableView } from "../../../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const keyOf = (c: BridgeCard) => `${c.suit}${c.rank}`;
const keyLabel = (k: string) => (k === "?" ? "—" : `${SUIT_SYMBOL[k[0]]}${RANK_LABEL[+k.slice(1)] ?? k.slice(1)}`);
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };

export default function PartnershipPracticePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { hasRole, loading } = useSession();
  const [state, setState] = useState<PartnershipPracticeState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const paced = usePacedDeal();
  const busy = paced.busy;

  const load = useCallback(() => api.partnershipPractice(id).then((r) => setState(r.practice), setError), [id]);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void load(); }, [hasRole, load]);

  // Your card shows at once; each bot card that follows is revealed on the same
  // 2–3s beat as every other deal surface (see usePacedDeal). The play endpoints
  // return the whole `PartnershipPracticeState`; we hand the paced hook just the
  // `SoloDeclarerStateView` / `CoopView` it diffs, then merge it back.
  const play = useCallback((hand: "declarer" | "dummy", card: BridgeCard) => {
    const p = state?.play;
    if (!p || paced.busy) return;
    void paced.runMove(
      { tricks: p.tricks, currentTrick: p.currentTrick },
      async () => (await api.playPartnershipPractice(id, hand, card)).practice.play!,
      (next) => setState((s) => (s ? { ...s, play: next } : s)),
      setError,
    );
  }, [id, state?.play, paced]);
  const coopPlay = useCallback((card: BridgeCard) => {
    const co = state?.coop;
    if (!co || paced.busy) return;
    void paced.runMove(
      { tricks: co.tricks, currentTrick: co.currentTrick },
      async () => (await api.coopPlayPartnershipPractice(id, card)).practice.coop!,
      (next) => setState((s) => (s ? { ...s, coop: next } : s)),
      setError,
    );
  }, [id, state?.coop, paced]);

  const legal = useMemo(() => new Set(state?.play?.legalCardKeys ?? state?.coop?.legalCardKeys ?? []), [state?.play?.legalCardKeys, state?.coop?.legalCardKeys]);

  // Live updates for a co-op deal via SSE — partner's moves and the bot's
  // arrive without a poll.
  const isCoop = state?.kind === "coop_defence" || state?.kind === "coop_declarer";
  useEffect(() => {
    if (!isCoop) return;
    const es = new EventSource(`/api/partnership/practice/${id}/stream`);
    es.onmessage = (e) => {
      try {
        const data = JSON.parse(e.data);
        if (data?.practice) setState(data.practice);
      } catch { /* ignore keep-alives */ }
    };
    es.onerror = () => { /* EventSource auto-reconnects */ };
    return () => es.close();
  }, [isCoop, id]);

  if (!hasRole("learner")) return null;

  const back = <Link className="btn btn-s btn-sm" href="/partnership">← Partnership</Link>;

  if (error != null && !state) return <><div className="phead"><h1>Practice deal</h1></div><ErrorPanel error={error} />{back}</>;
  if (!state) return <p className="small dim">Loading…</p>;

  // --- co-op play (defence or declarer) ---
  if ((state.kind === "coop_defence" || state.kind === "coop_declarer") && state.coop) {
    const co = state.coop;
    const complete = co.status === "complete";
    const declarer = co.role === "declarer";
    const slips = co.result?.plays.filter((x) => !x.optimal) ?? [];
    const rev = paced.reveal;
    const coTricks = rev ? rev.tricks : co.tricks;
    const coCurrent = rev ? rev.currentTrick : co.currentTrick;
    const coPlays = [...coTricks.flatMap((t) => t.cards), ...coCurrent];
    const coRemaining = (s: BridgeSeat) => 13 - coPlays.filter((x) => x.seat === s).length;
    const coNsWon = coTricks.filter((t) => t.winner && pairOf(t.winner) === "S").length;
    const coInFlight = new Set(rev ? rev.currentTrick.slice(co.currentTrick.length).map((x) => keyOf(x.card)) : []);
    const coFilter = (cards: BridgeCard[]) => cards.filter((c) => !coInFlight.has(keyOf(c)));
    // What you can see: your own hand always; the other hand when it's your
    // partner (co-declare) or the revealed dummy (co-defend, after the lead).
    const coHands: Partial<Record<BridgeSeat, BridgeCard[]>> = { [co.yourSeat]: coFilter(co.yourHand) };
    if (declarer || co.dummyRevealed) coHands[co.otherHand.seat] = coFilter(co.otherHand.cards);
    const coView: DealTableView = {
      bottomSeat: co.yourSeat,
      hands: coHands,
      currentTrick: coCurrent,
      remaining: { N: coRemaining("N"), E: coRemaining("E"), S: coRemaining("S"), W: coRemaining("W") },
      activeSeat: rev ? rev.activeSeat : complete ? null : co.turnSeat,
      collecting: rev?.collecting ?? null,
      centreLabel: coCurrent.length ? undefined : `Trick ${coTricks.length + 1}`,
      nsWon: coNsWon,
      ewWon: coTricks.length - coNsWon,
    };
    return (
      <>
        <div className="phead">
          <span className="lab">Partnership practice · {declarer ? "declare together" : "defend together"}</span>
          <h1>{complete ? "Hand over" : `${declarer ? "Make" : "Defend"} ${state.contract}`}</h1>
          <p className="sub">
            You sit {SEAT_NAME[co.yourSeat]}; your partner sits {SEAT_NAME[co.partnerSeat]}. You take turns playing your own hand
            {declarer ? "; the bot defends." : "; the bot declares and plays dummy."}
          </p>
        </div>
        <section className="panel panel-b">
          <div className="deal-status">
            <span className="badge badge-k">{state.contract}</span>
            <span className="small muted">Your side {co.yourSideTricks} · {co.tricksPlayed}/13</span>
            <span className="small"><b>{complete ? "hand over" : rev ? "watch the play" : co.turnLabel}</b> · {declarer ? `make with ${co.parTricks}` : `beat with ${co.parTricks}`}</span>
          </div>
          {!declarer && !co.dummyRevealed && <p className="small dim">Dummy stays face down until the opening lead.</p>}
          <SeatLegend />
          <DealTable
            view={coView}
            onPlay={(seat, card) => { if (seat === co.yourSeat && !complete && co.turnIsYou) coopPlay(card); }}
            interactiveSeats={[co.yourSeat]}
            legalCardKeys={legal}
            busy={busy}
          />
          {!complete && !co.turnIsYou && !rev && <p className="small dim">Live — {co.turnLabel.toLowerCase()}.</p>}
          {error != null && <ErrorPanel error={error} />}
          {complete && co.result && (
            <div className={co.result.made ? "note note-k" : "note"}>
              <span className="lab">Result</span>
              <h3>
                Your side took {co.result.sideTricks} trick{co.result.sideTricks === 1 ? "" : "s"} —{" "}
                {declarer
                  ? co.result.made ? "contract made." : "contract went down."
                  : co.result.made ? "contract defeated." : "contract made."}
              </h3>
              <p>
                {declarer ? "Needed" : "Beat it with"} {co.result.parTricks}. {slips.length} sub-optimal card{slips.length === 1 ? "" : "s"} across the pair.
              </p>
              {slips.length > 0 && (
                <ol className="ptprac-diff">
                  {slips.map((x, i) => (
                    <li key={i}>
                      <span className="ptprac-diff-t">T{x.trick} {x.seat}</span>
                      <span>played <b>{keyLabel(x.card)}</b></span>
                      <span className="small dim">best {x.best.length ? x.best.map(keyLabel).join("/") : "—"}</span>
                    </li>
                  ))}
                </ol>
              )}
            </div>
          )}
        </section>
        {back}
      </>
    );
  }

  if (state.mode === "waiting") {
    return (
      <>
        <div className="phead">
          <span className="lab">Partnership practice</span>
          <h1>Your line is in</h1>
          <p className="sub">Waiting for {state.waitingFor} to play {state.contract}. Check back once they&rsquo;ve finished to compare.</p>
        </div>
        {back}
      </>
    );
  }

  if (state.mode === "comparison" && state.comparison) {
    const c = state.comparison;
    const a = c.agreement;
    return (
      <>
        <div className="phead">
          <span className="lab">Partnership practice · {c.contract}</span>
          <h1>{c.headline}</h1>
        </div>
        <section className="panel panel-b ptprac-scores">
          <div><span className="lab">{c.you.name}</span><b>{c.you.tricksMade}</b><span className="small dim">−{c.you.tricksLost} vs best</span></div>
          <div><span className="lab">Par</span><b>{c.parTricks}</b></div>
          <div><span className="lab">{c.partner.name}</span><b>{c.partner.tricksMade}</b><span className="small dim">−{c.partner.tricksLost} vs best</span></div>
        </section>
        <section className="panel panel-b">
          <span className="lab">How your lines lined up</span>
          <p className="small">
            {a.bothOptimal}/{a.gradedTricks} tricks you both played the best card
            {a.sameCard !== a.bothOptimal && ` · ${a.sameCard} identical cards`}
            {(a.youOnly + a.partnerOnly + a.neither) > 0 && ` · ${a.youOnly + a.partnerOnly + a.neither} where you diverged`}.
          </p>
          {c.rows.length === 0 ? (
            <p className="small dim">No divergence — you played the deal the same, optimal way.</p>
          ) : (
            <ol className="ptprac-diff">
              {c.rows.map((r, i) => (
                <li key={i}>
                  <span className="ptprac-diff-t">T{r.trick} {SEAT_NAME[r.seat as BridgeSeat]?.[0] ?? r.seat}</span>
                  <span>{c.you.name}: <b>{keyLabel(r.your)}</b></span>
                  <span>{c.partner.name}: <b>{keyLabel(r.partner)}</b></span>
                  <span className="small dim">best {r.best.length ? r.best.map(keyLabel).join("/") : "—"} · {r.note}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
        {back}
      </>
    );
  }

  // mode === "play"
  const p = state.play!;
  const complete = p.status === "complete";
  const rev = paced.reveal;
  const pTricks = rev ? rev.tricks : p.tricks;
  const pCurrent = rev ? rev.currentTrick : p.currentTrick;
  const pPlays = [...pTricks.flatMap((t) => t.cards), ...pCurrent];
  const pRemaining = (s: BridgeSeat) => 13 - pPlays.filter((x) => x.seat === s).length;
  const pNsWon = pTricks.filter((t) => t.winner && pairOf(t.winner) === "S").length;
  const pInFlight = new Set(rev ? rev.currentTrick.slice(p.currentTrick.length).map((x) => keyOf(x.card)) : []);
  const pHand = (cards: BridgeCard[]) => cards.filter((c) => !pInFlight.has(keyOf(c)));
  const pView: DealTableView = {
    bottomSeat: p.declarer,
    hands: { [p.declarer]: pHand(p.yourHand), [p.dummy]: pHand(p.dummyHand) },
    currentTrick: pCurrent,
    remaining: { N: pRemaining("N"), E: pRemaining("E"), S: pRemaining("S"), W: pRemaining("W") },
    activeSeat: rev ? rev.activeSeat : complete ? null : p.turn,
    collecting: rev?.collecting ?? null,
    centreLabel: pCurrent.length ? undefined : `Trick ${pTricks.length + 1}`,
    nsWon: pNsWon,
    ewWon: pTricks.length - pNsWon,
  };
  const pTurnLabel = complete
    ? "hand over"
    : rev
      ? "watch the play"
      : p.turn === p.declarer
        ? "your turn"
        : p.turn === p.dummy
          ? "play from dummy"
          : `${p.turn ? SEAT_NAME[p.turn] : "…"} to play`;

  return (
    <>
      <div className="phead">
        <span className="lab">Partnership practice{state.themeLabel ? ` · ${state.themeLabel}` : ""}</span>
        <h1>Play {p.contract}</h1>
        <p className="sub">You hold {SEAT_NAME[p.declarer]} and dummy; the bot plays the defenders. Your partner plays the same deal separately.</p>
      </div>
      <section className="panel panel-b">
        <div className="deal-status">
          <span className="badge badge-k">{p.contract}</span>
          <span className="small muted">Won {p.declarerWon} · lost {p.defenceWon} · {p.tricksPlayed}/13</span>
          <span className="small"><b>{pTurnLabel}</b> · par {p.parTricks}</span>
        </div>
        <SeatLegend />
        <DealTable
          view={pView}
          onPlay={(seat, card) => play(seat === p.declarer ? "declarer" : "dummy", card)}
          legalCardKeys={legal}
          busy={busy}
        />
        {error != null && <ErrorPanel error={error} />}
        {complete && (
          <div className="note note-k">
            <span className="lab">Your line is in</span>
            <p>You made {p.tricksMade} ({p.beatContract ? "contract made" : "one short"}), par {p.parTricks}. Your partner plays the same deal — you&rsquo;ll compare once they finish.</p>
          </div>
        )}
      </section>
      {back}
    </>
  );
}
