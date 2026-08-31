"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type PartnershipPracticeState } from "@/lib/api";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const keyOf = (c: BridgeCard) => `${c.suit}${c.rank}`;
const label = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;
const keyLabel = (k: string) => (k === "?" ? "—" : `${SUIT_SYMBOL[k[0]]}${RANK_LABEL[+k.slice(1)] ?? k.slice(1)}`);
const red = (c: BridgeCard) => c.suit === "H" || c.suit === "D";
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };
const bySuit = (cards: BridgeCard[]) => {
  const order = { S: 0, H: 1, C: 2, D: 3 } as const;
  return [...cards].sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
};

function Cards({ cards, legal, onPlay, busy }: {
  cards: BridgeCard[]; legal?: Set<string>; onPlay?: (c: BridgeCard) => void; busy?: boolean;
}) {
  return (
    <div className="rush-cards">
      {bySuit(cards).map((c) => {
        const playable = legal?.has(keyOf(c)) ?? false;
        return onPlay ? (
          <button key={keyOf(c)} className={`rush-card${red(c) ? " red-suit" : " black-suit"}`} disabled={busy || !playable} onClick={() => onPlay(c)}>{label(c)}</button>
        ) : (
          <span key={keyOf(c)} className={`rush-card is-static${red(c) ? " red-suit" : " black-suit"}`}>{label(c)}</span>
        );
      })}
    </div>
  );
}

export default function PartnershipPracticePage() {
  const router = useRouter();
  const params = useParams<{ id: string }>();
  const id = params.id;
  const { hasRole, loading } = useSession();
  const [state, setState] = useState<PartnershipPracticeState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.partnershipPractice(id).then((r) => setState(r.practice), setError), [id]);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("learner")) void load(); }, [hasRole, load]);

  const play = useCallback((hand: "declarer" | "dummy", card: BridgeCard) => {
    setBusy(true);
    api.playPartnershipPractice(id, hand, card).then((r) => setState(r.practice), setError).finally(() => setBusy(false));
  }, [id]);
  const coopPlay = useCallback((card: BridgeCard) => {
    setBusy(true);
    api.coopPlayPartnershipPractice(id, card).then((r) => setState(r.practice), setError).finally(() => setBusy(false));
  }, [id]);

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
          <div className="rush-hand">
            <span className="lab">{declarer ? `Partner · ${SEAT_NAME[co.otherHand.seat]}` : `Dummy · ${SEAT_NAME[co.otherHand.seat]}`}</span>
            {declarer || co.dummyRevealed
              ? <Cards cards={co.otherHand.cards} />
              : <p className="small dim">Face down until the opening lead is made.</p>}
          </div>
          {co.currentTrick.length > 0 && (
            <div className="rush-hand">
              <span className="lab">This trick</span>
              <div className="rush-cards">
                {co.currentTrick.map((tc, i) => (
                  <span key={i} className={`rush-card is-static${red(tc.card) ? " red-suit" : " black-suit"}`}>{tc.seat[0]} {label(tc.card)}</span>
                ))}
              </div>
            </div>
          )}
          <div className="rush-hand">
            <span className="lab">You · {SEAT_NAME[co.yourSeat]} — {complete ? "hand over" : co.turnLabel}</span>
            <Cards cards={co.yourHand} legal={co.turnIsYou ? legal : undefined} onPlay={complete || !co.turnIsYou ? undefined : coopPlay} busy={busy} />
          </div>
          <p className="small dim">
            Your side has {co.yourSideTricks} · {co.tricksPlayed}/13 · {declarer ? `make it with ${co.parTricks}` : `beat it with ${co.parTricks}`}.
          </p>
          {!complete && !co.turnIsYou && <p className="small dim">Live — {co.turnLabel.toLowerCase()}.</p>}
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
  const yourTurn = !complete && (p.turn === p.declarer || p.turn === p.dummy);
  const onPlay = (seat: "declarer" | "dummy") => (complete || !yourTurn ? undefined : (card: BridgeCard) => play(seat, card));

  return (
    <>
      <div className="phead">
        <span className="lab">Partnership practice{state.themeLabel ? ` · ${state.themeLabel}` : ""}</span>
        <h1>Play {p.contract}</h1>
        <p className="sub">You hold {SEAT_NAME[p.declarer]} and dummy; the bot plays the defenders. Your partner plays the same deal separately.</p>
      </div>
      <section className="panel panel-b">
        <div className="rush-hand">
          <span className="lab">Dummy · {SEAT_NAME[p.dummy]}{!complete && p.turn === p.dummy ? " · play from here" : ""}</span>
          <Cards cards={p.dummyHand} legal={p.turn === p.dummy ? legal : undefined} onPlay={onPlay("dummy")} busy={busy} />
        </div>
        {p.currentTrick.length > 0 && (
          <div className="rush-hand">
            <span className="lab">This trick</span>
            <div className="rush-cards">
              {p.currentTrick.map((tc, i) => (
                <span key={i} className={`rush-card is-static${red(tc.card) ? " red-suit" : " black-suit"}`}>{tc.seat[0]} {label(tc.card)}</span>
              ))}
            </div>
          </div>
        )}
        <div className="rush-hand">
          <span className="lab">You · {SEAT_NAME[p.declarer]}{complete ? "" : p.turn === p.declarer ? " · your turn" : ` · ${p.turn ? SEAT_NAME[p.turn] : "…"}`}</span>
          <Cards cards={p.yourHand} legal={p.turn === p.declarer ? legal : undefined} onPlay={onPlay("declarer")} busy={busy} />
        </div>
        <p className="small dim">Won {p.declarerWon} · lost {p.defenceWon} · {p.tricksPlayed}/13 · par {p.parTricks}.</p>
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
