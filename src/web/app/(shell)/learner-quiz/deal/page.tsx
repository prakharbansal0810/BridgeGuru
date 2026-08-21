"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, ApiError, type BridgeCard, type BridgeSeat, type PlacementState } from "@/lib/api";
import { LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK = { 11: "J", 12: "Q", 13: "K", 14: "A" } as Record<number, string>;
const cardKey = (card: BridgeCard) => `${card.suit}${card.rank}`;

function CardButton({ card, enabled, onClick }: { card: BridgeCard; enabled: boolean; onClick: () => void }) {
  return <button className={`playing-card suit-${card.suit.toLowerCase()}`} disabled={!enabled} onClick={onClick} aria-label={`${SUIT_SYMBOL[card.suit]} ${RANK[card.rank] || card.rank}`}><b>{RANK[card.rank] || card.rank}</b><span>{SUIT_SYMBOL[card.suit]}</span></button>;
}

function DealStage({ state, onUpdate }: { state: PlacementState; onUpdate: (next: PlacementState) => void }) {
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const legal = useMemo(() => new Set(state.legalCardKeys || []), [state.legalCardKeys]);
  async function play(seat: "N" | "S", card: BridgeCard) { setBusy(true); setError(null); try { onUpdate(await api.playPlacementCard(state.assessmentId, seat === "N" ? "dummy" : "declarer", card)); } catch (err) { setError(err instanceof Error ? err.message : "That card could not be played."); } finally { setBusy(false); } }
  const hand = (seat: BridgeSeat) => <div className="card-hand">{(state.hands?.[seat] || []).map((card) => <CardButton key={cardKey(card)} card={card} enabled={!busy && state.turn === seat && legal.has(cardKey(card))} onClick={() => play(seat as "N" | "S", card)} />)}</div>;
  return <><div className="phead"><span className="lab">Adaptive placement · {state.difficulty} challenge</span><h1>Plan and play the deal</h1><p className="sub">You are South, declarer in 3NT. Play both your hand and dummy. Legal choices are highlighted; defenders play automatically.</p></div>
    <div className="deal-status"><span className="badge badge-k">{state.contract}</span><span className="small muted">{state.tricks?.length || 0} of 13 tricks complete</span><span className="small"><b>{state.turn === "N" ? "Your turn from dummy" : state.turn === "S" ? "Your turn from South" : "Defenders are playing"}</b></span></div>
    <div className="placement-table"><div className="table-hand north"><span className="lab">North · Dummy</span>{hand("N")}</div><div className="table-seat west"><span>W</span></div><div className="current-trick">{state.currentTrick?.length ? state.currentTrick.map((play) => <span className={`trick-card suit-${play.card.suit.toLowerCase()}`} key={`${play.seat}-${cardKey(play.card)}`}><small>{play.seat}</small>{RANK[play.card.rank] || play.card.rank}{SUIT_SYMBOL[play.card.suit]}</span>) : <p className="small dim">Next trick</p>}</div><div className="table-seat east"><span>E</span></div><div className="table-hand south"><span className="lab">South · Declarer</span>{hand("S")}</div></div>
    {error && <p className="feedback">{error}</p>}<p className="small dim placement-hint">Think before each card: count your immediate winners, identify the suit that can produce more tricks, then protect your entries.</p></>;
}

function ResultStage({ state }: { state: PlacementState }) {
  const outcome = state.decisionPointStatus === "correct" ? "You recognised and took the key finesse." : state.decisionPointStatus === "not_reached" ? "The key declarer-play decision was not reached in this deal." : "The deal contained a finesse opportunity that was missed this time.";
  return <><div className="phead"><span className="lab">Placement complete</span><h1>Your indicative level is {LEVEL[state.resultLevel || ""] || state.resultLevel}</h1><p className="sub">This result reflects observed play in a freshly generated deal. Your instructor can refine it through further observation.</p></div>
    <div className="result-grid"><div className="panel"><div className="panel-b"><span className="lab">Assessment summary</span><div className="result-score"><strong>{state.declarerTricksWon}</strong><span>Declarer tricks</span></div><p className="learning-result">{outcome}</p></div></div><div className="panel"><div className="panel-b"><span className="lab">Recommended starting point</span><h2>{state.recommendation?.title}</h2><ul className="concept-list">{state.recommendation?.concepts.map((concept) => <li key={concept}>{concept}</li>)}</ul><Link href="/find-instructor" className="btn btn-p">Find the right instructor →</Link></div></div></div>
    <div className="btn-row" style={{ marginTop: "var(--s4)" }}><Link href="/learner-dashboard" className="btn btn-q">Back to my learning</Link><Link href="/learner-quiz" className="btn btn-q">Start a new assessment</Link></div></>;
}

export default function PlacementDealPage() {
  const router = useRouter(); const { hasRole, loading } = useSession(); const [state, setState] = useState<PlacementState | null>(null); const [error, setError] = useState<string | null>(null);
  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [loading, hasRole, router]);
  useEffect(() => { if (!hasRole("learner")) return; api.placementState().then(setState).catch((err) => { if (err instanceof ApiError && err.status === 404) router.replace("/learner-quiz"); else setError(err instanceof Error ? err.message : "Unable to load placement."); }); }, [hasRole, router]);
  if (error) return <div className="note"><h4>Placement unavailable</h4><p className="small">{error}</p></div>;
  if (!state) return <p className="small dim">Preparing your placement…</p>;
  if (state.status === "deal_in_progress") return <DealStage state={state} onUpdate={setState} />;
  return <ResultStage state={state} />;
}
