"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BothSidesState, type BridgeCard, type BridgeSeat, type DefenceDealSummary, type DefenceRunState, type DefenceRungSummary, type GeneratedDefenceDrillSummary, type SignalCheckpoint } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";
import { DealTable, ReplayAnalysis, SeatLegend, pairOf, usePacedDeal, type DealTableView } from "../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const key = (c: BridgeCard) => `${c.suit}${c.rank}`;
const label = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };

function SignalCheck({ card, note, checkpoint }: { card: BridgeCard; note: string; checkpoint: SignalCheckpoint }) {
  const [guess, setGuess] = useState<number | null>(null);
  return (
    <div className="note note-k defence-signal">
      <span className="lab">Partner played {label(card)}</span>
      <p className="small"><strong>{checkpoint.prompt}</strong></p>
      <div className="defence-signal-options">
        {checkpoint.options.map((option, index) => (
          <button
            key={index}
            className={`btn btn-q btn-sm${guess === null ? "" : index === checkpoint.correctIndex ? " is-right" : guess === index ? " is-wrong" : ""}`}
            disabled={guess !== null}
            onClick={() => setGuess(index)}
          >
            {option}
          </button>
        ))}
      </div>
      {guess !== null && (
        <p className="small">
          {guess === checkpoint.correctIndex ? "Right. " : "Not quite. "}{checkpoint.explanation}
          <br /><span className="dim">{note}</span>
        </p>
      )}
    </div>
  );
}

export default function DefencePage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [deals, setDeals] = useState<DefenceDealSummary[] | null>(null);
  const [rungs, setRungs] = useState<DefenceRungSummary[]>([]);
  const [generated, setGenerated] = useState<GeneratedDefenceDrillSummary[]>([]);
  const [state, setState] = useState<DefenceRunState | null>(null);
  const [bothSides, setBothSides] = useState<BothSidesState | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const paced = usePacedDeal();

  const loadDeals = useCallback(
    () => api.defenceDeals().then((r) => { setDeals(r.deals); setRungs(r.rungs); setGenerated(r.generated); }, setError),
    [],
  );
  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [isSignedIn, loading, router]);
  useEffect(() => { if (hasRole("learner")) void loadDeals(); }, [hasRole, loadDeals]);

  const resume = useCallback((attemptId: string) => {
    setBusy(true);
    setError(null);
    api.defenceAttempt(attemptId).then(setState, setError).finally(() => setBusy(false));
  }, []);

  // Deep link from /improve ("play this generated hand"): ?resume=<attemptId>.
  useEffect(() => {
    if (!hasRole("learner")) return;
    const id = new URLSearchParams(window.location.search).get("resume");
    if (!id) return;
    router.replace("/defence");
    void Promise.resolve().then(() => resume(id));
  }, [hasRole, resume, router]);

  const start = useCallback((versionId: string) => {
    setBusy(true);
    setError(null);
    api.startDefenceDeal(versionId).then(setState, setError).finally(() => setBusy(false));
  }, []);
  const startGenerated = useCallback((theme: string) => {
    setBusy(true);
    setError(null);
    api.startGeneratedDefenceDeal(theme).then(setState, setError).finally(() => setBusy(false));
  }, []);
  const play = useCallback((card: BridgeCard) => {
    if (!state || busy || paced.busy) return;
    setError(null);
    void paced.runMove({ tricks: state.tricks, currentTrick: state.currentTrick }, () => api.playDefenceCard(state.attemptId, card), setState, setError);
  }, [state, busy, paced]);

  const openBothSides = useCallback((versionId: string) => {
    setBusy(true);
    setError(null);
    api.startBothSides(versionId).then((s) => { setBothSides(s); setState(null); }, setError).finally(() => setBusy(false));
  }, []);
  const playBothSides = useCallback((hand: "declarer" | "dummy", card: BridgeCard) => {
    if (!bothSides || busy || paced.busy) return;
    setError(null);
    void paced.runMove(
      { tricks: bothSides.tricks, currentTrick: bothSides.currentTrick },
      () => api.playBothSides(bothSides.dealVersionId, bothSides.playLog, hand, card),
      setBothSides,
      setError,
    );
  }, [bothSides, busy, paced]);

  const legal = useMemo(() => new Set(state?.legalCardKeys ?? []), [state?.legalCardKeys]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Defence practice" />;
  if (error && !state && !bothSides && !deals) return <ErrorPanel error={error} />;

  // --- Both-Sides: declare the deal you just defended ---
  if (bothSides) {
    const bsComplete = bothSides.status === "complete";
    const bsLegal = new Set(bothSides.legalCardKeys);
    const decl = bothSides.declarer;
    const dum = bothSides.dummy;
    const rev = paced.reveal;
    const bsTricks = rev ? rev.tricks : bothSides.tricks;
    const bsCurrent = rev ? rev.currentTrick : bothSides.currentTrick;
    const bsPlays = [...bsTricks.flatMap((t) => t.cards), ...bsCurrent];
    const bsRemaining = (s: BridgeSeat) => 13 - bsPlays.filter((p) => p.seat === s).length;
    const bsNsWon = bsTricks.filter((t) => t.winner && pairOf(t.winner) === "S").length;
    const bsEwWon = bsTricks.length - bsNsWon;
    // Mid-reveal, a card that's already landed in the arena comes off its owner's hand row.
    const bsInFlight = new Set(rev ? rev.currentTrick.slice(bothSides.currentTrick.length).map((p) => `${p.card.suit}${p.card.rank}`) : []);
    const bsHand = (cards: BridgeCard[]) => cards.filter((c) => !bsInFlight.has(`${c.suit}${c.rank}`));
    const bsView: DealTableView = {
      bottomSeat: decl,
      hands: { [decl]: bsHand(bothSides.yourHand), [dum]: bsHand(bothSides.dummyHand) },
      currentTrick: bsCurrent,
      remaining: { N: bsRemaining("N"), E: bsRemaining("E"), S: bsRemaining("S"), W: bsRemaining("W") },
      activeSeat: rev ? rev.activeSeat : bsComplete ? null : bothSides.turn,
      collecting: rev?.collecting ?? null,
      centreLabel: bsCurrent.length ? undefined : `Trick ${bsTricks.length + 1}`,
      nsWon: bsNsWon,
      ewWon: bsEwWon,
    };
    const turnLabel = bsComplete
      ? "hand over"
      : rev
        ? "watch the play"
        : bothSides.turn === decl
          ? "your turn"
          : bothSides.turn === dum
            ? "play from dummy"
            : `${bothSides.turn ? SEAT_NAME[bothSides.turn] : "…"} to play`;
    return (
      <>
        <div className="phead">
          <span className="lab">Defence · Both-Sides</span>
          <h1>{bothSides.title} — now make it</h1>
          <p className="sub">Same deal, declarer&rsquo;s chair. You play {SEAT_NAME[decl]} and dummy ({SEAT_NAME[dum]}); the other two seats are the bot.</p>
        </div>
        <div className="panel">
          <div className="panel-b">
            <div className="spread">
              <span className="lab">Both-Sides · {SEAT_NAME[decl]} declares</span>
              <button className="btn btn-s" onClick={() => { setBothSides(null); setError(null); void loadDeals(); }}>← All deals</button>
            </div>
            <div className="deal-status">
              <span className="badge badge-k">{bothSides.contract}</span>
              <span className="small muted">Won {bothSides.declarerWon} · lost {bothSides.defenceWon} · {bothSides.tricksPlayed}/13</span>
              <span className="small"><b>{turnLabel}</b> · par {bothSides.parTricks}</span>
            </div>
            {error ? <ErrorPanel error={error} /> : null}
            <SeatLegend />
            <DealTable
              view={bsView}
              onPlay={(seat, card) => playBothSides(seat === decl ? "declarer" : "dummy", card)}
              legalCardKeys={bsLegal}
              busy={busy || paced.busy}
            />
            {bsComplete && (
              <div className={bothSides.beatContract ? "note note-k" : "note"}>
                <span className="lab">Result</span>
                <h3>You made {bothSides.tricksMade} trick{bothSides.tricksMade === 1 ? "" : "s"} — {bothSides.beatContract ? "contract made." : "one short."}</h3>
                <p>Double-dummy par is {bothSides.parTricks}. {bothSides.keyIdea}</p>
                <div className="spread">
                  <button className="btn btn-p" onClick={() => openBothSides(bothSides.dealVersionId)}>Play it again</button>
                  <button className="btn btn-s" onClick={() => { setBothSides(null); setError(null); void loadDeals(); }}>Back to the ladder</button>
                </div>
              </div>
            )}
          </div>
        </div>
      </>
    );
  }

  // --- deal picker ---
  if (!state) {
    return (
      <>
        <div className="phead">
          <span className="lab">Defence</span>
          <h1>Practise the hardest skill, on your own</h1>
          <p className="sub">
            You sit West and defend. Your partner signals, declarer plays double-dummy, and when the hand is over
            every card you played is scored against the best defence.
          </p>
        </div>
        {error ? <ErrorPanel error={error} /> : null}
        {!deals ? <p className="small dim">Loading deals…</p> : (
          <div className="defence-rungs">
            {rungs.map((r) => (
              <section key={r.rung} className="defence-rung-block">
                <div className="defence-rung-head">
                  <span className={`defence-rung${r.mastered ? " is-mastered" : ""}`}>{r.rung}</span>
                  <div>
                    <span className="lab">{r.skill}{r.mastered ? " · mastered" : r.dealCount > 0 ? ` · ${r.atPar}/${r.dealCount} at par` : ""}</span>
                    <p className="small dim">{r.blurb}</p>
                  </div>
                </div>
                {r.comingSoon ? (
                  <p className="small dim defence-rung-soon">Authored deals for this rung are on the way.</p>
                ) : (
                  <ol className="defence-ladder">
                    {deals.filter((d) => d.rung === r.rung).map((deal) => (
                      <li key={deal.versionId}>
                        <button
                          className="panel panel-b"
                          disabled={busy}
                          onClick={() => (deal.resumeAttemptId ? resume(deal.resumeAttemptId) : start(deal.versionId))}
                        >
                          <div className="defence-ladder-head">
                            <div>
                              <h3>{deal.title}{deal.bothSides ? <span className="badge defence-bs-tag">Both-Sides</span> : null}</h3>
                            </div>
                            <span className={`badge${deal.reachedPar ? " badge-a" : ""}`}>
                              {deal.resumeAttemptId
                                ? "resume"
                                : deal.reachedPar
                                  ? "✓ par"
                                  : deal.attempted
                                    ? `best ${deal.bestDefenderTricks}/${deal.parDefenderTricks}`
                                    : "new"}
                            </span>
                          </div>
                          <p className="small">{deal.brief}</p>
                          <p className="small dim">{deal.auctionNote}</p>
                        </button>
                      </li>
                    ))}
                  </ol>
                )}
              </section>
            ))}
          </div>
        )}

        {generated.length > 0 && (
          <div className="defence-generated-block">
            <h2>Generated drills</h2>
            <p className="small dim">Fresh hands the engine built for weaknesses in your game. Each retry is a new hand.</p>
            <ol className="defence-ladder">
              {generated.map((g) => (
                <li key={g.versionId}>
                  <button
                    className="panel panel-b"
                    disabled={busy}
                    onClick={() => (g.resumeAttemptId ? resume(g.resumeAttemptId) : startGenerated(g.themeSlug))}
                  >
                    <div className="defence-ladder-head">
                      <span className="defence-rung">{g.difficulty?.score ?? "•"}</span>
                      <div>
                        <span className="lab">{g.difficulty?.band ?? "generated"} · level {g.difficulty?.score ?? "?"}</span>
                        <h3>{g.title}</h3>
                      </div>
                      <span className={`badge${g.reachedPar ? " badge-a" : ""}`}>
                        {g.resumeAttemptId
                          ? "resume"
                          : g.reachedPar
                            ? "✓ par"
                            : g.bestDefenderTricks !== null
                              ? `best ${g.bestDefenderTricks}/${g.parDefenderTricks ?? "?"}`
                              : "play"}
                      </span>
                    </div>
                    <p className="small dim">Tap to {g.resumeAttemptId ? "resume" : "deal a fresh hand for this weakness"}.</p>
                  </button>
                </li>
              ))}
            </ol>
          </div>
        )}
      </>
    );
  }

  const complete = state.status === "complete";
  const yourMistakes = state.postMortem?.filter((p) => p.seat === "W" && !p.wasOptimal) ?? [];
  const partnerMistakes = state.postMortem?.filter((p) => p.seat === "E" && !p.wasOptimal).length ?? 0;

  const rev = paced.reveal;
  const dTricks = rev ? rev.tricks : state.tricks;
  const dCurrent = rev ? rev.currentTrick : state.currentTrick;
  const dPlays = [...dTricks.flatMap((t) => t.cards), ...dCurrent];
  const dRemaining = (s: BridgeSeat) => 13 - dPlays.filter((x) => x.seat === s).length;
  const dNsWon = dTricks.filter((t) => t.winner && pairOf(t.winner) === "S").length;
  const dInFlight = new Set(rev ? rev.currentTrick.slice(state.currentTrick.length).map((p) => key(p.card)) : []);
  const dFilter = (cards: BridgeCard[]) => cards.filter((c) => !dInFlight.has(key(c)));
  // You sit West. True compass: dummy (North) is on your left, partner (East)
  // opposite you, declarer (South) on your right. You only ever see your own
  // hand and — once you've led — dummy.
  const dHands: Partial<Record<BridgeSeat, BridgeCard[]>> = { W: dFilter(state.yourHand) };
  if (state.dummyRevealed) dHands[state.dummy.seat] = dFilter(state.dummy.cards);
  const dView: DealTableView = {
    bottomSeat: "W",
    hands: dHands,
    currentTrick: dCurrent,
    remaining: { N: dRemaining("N"), E: dRemaining("E"), S: dRemaining("S"), W: dRemaining("W") },
    activeSeat: rev ? rev.activeSeat : complete ? null : state.turn,
    collecting: rev?.collecting ?? null,
    centreLabel: dCurrent.length ? undefined : `Trick ${dTricks.length + 1}`,
    nsWon: dNsWon,
    ewWon: dTricks.length - dNsWon,
  };
  const dTurnLabel = complete
    ? "hand over"
    : rev
      ? "watch the play"
      : state.turn === "W"
        ? "your turn"
        : `waiting on ${state.turn ? SEAT_NAME[state.turn] : "…"}`;

  return (
    <>
      <div className="phead">
        <span className="lab">Defence · {state.theme}</span>
        <h1>{state.title}</h1>
        <p className="sub">{state.brief}</p>
        <p className="small dim">{state.auctionNote}</p>
      </div>

      <div className="bidding-layout">
        <main className="panel">
          <div className="panel-b">
            <div className="spread">
              <span className="lab">You defend · West</span>
              <button className="btn btn-s" onClick={() => { setState(null); setError(null); }}>← All deals</button>
            </div>
            <div className="deal-status">
              <span className="badge badge-k">{state.contract}</span>
              <span className="small muted">Your side {dTricks.filter((t) => t.winner === "E" || t.winner === "W").length} · {dTricks.length}/13</span>
              <span className="small"><b>{dTurnLabel}</b></span>
            </div>
            {!state.dummyRevealed && (
              <p className="small dim">Dummy is face down until you make the opening lead — a blind choice from the auction and your own hand.</p>
            )}
            <SeatLegend />
            <DealTable
              view={dView}
              onPlay={(seat, card) => { if (seat === "W" && !complete && !rev && state.turn === "W") play(card); }}
              interactiveSeats={["W"]}
              legalCardKeys={legal}
              busy={busy || paced.busy}
            />

            {state.partnerSignal && !complete && !paced.reveal && (
              state.partnerSignal.checkpoint ? (
                <SignalCheck
                  key={`${state.tricks.length}-${key(state.partnerSignal.card)}`}
                  card={state.partnerSignal.card}
                  note={state.partnerSignal.note}
                  checkpoint={state.partnerSignal.checkpoint}
                />
              ) : (
                <p className="note note-k defence-signal">
                  <b>Partner played {label(state.partnerSignal.card)}.</b> {state.partnerSignal.note}
                </p>
              )
            )}
            {error ? <ErrorPanel error={error} /> : null}

            {complete && (
              <div className={state.beatContract ? "note note-k" : "note"}>
                <span className="lab">Result</span>
                <h3>
                  Your side took {state.defenderTricks} trick{state.defenderTricks === 1 ? "" : "s"}
                  {state.beatContract ? " — contract defeated." : " — contract made."}
                </h3>
                <p>
                  Best defence takes {state.parDefenderTricks}. You played{" "}
                  {state.result === "par" ? "to par." : `${(state.parDefenderTricks ?? 0) - (state.defenderTricks ?? 0)} short of par.`}
                  {" "}Your card play cost {state.yourTricksLost} trick{state.yourTricksLost === 1 ? "" : "s"} against double-dummy
                  {partnerMistakes > 0 ? ` (your partner-bot also slipped ${partnerMistakes} time${partnerMistakes === 1 ? "" : "s"})` : ""}.
                </p>
                <div className="spread">
                  <button className="btn btn-p" onClick={() => start(state.dealVersionId)}>Defend it again</button>
                  {deals?.find((d) => d.versionId === state.dealVersionId)?.bothSides && (
                    <button className="btn btn-q" disabled={busy} onClick={() => openBothSides(state.dealVersionId)}>Now make it →</button>
                  )}
                  <button className="btn btn-s" onClick={() => { setState(null); setError(null); }}>Try another deal</button>
                </div>
              </div>
            )}

            {complete && state.hands && state.postMortem && (
              <div className="panel" style={{ marginTop: "var(--s4)" }}><div className="panel-b">
                <span className="lab">Walk through this deal</span>
                <ReplayAnalysis
                  tricks={state.tricks}
                  analysis={{ plays: state.postMortem, totalTricksLost: state.postMortem.reduce((n, p) => n + p.tricksLost, 0) }}
                  contract={state.contract}
                  hands={state.hands}
                />
              </div></div>
            )}
          </div>
        </main>

        <aside className="note">
          <h4>The idea</h4>
          <p className="small">{state.keyIdea}</p>

          {complete && yourMistakes.length > 0 && (
            <>
              <span className="lab">Where you lost tricks</span>
              <ul className="small defence-mistakes">
                {yourMistakes.map((play, i) => (
                  <li key={i}>
                    <strong>Trick {play.trickNumber}:</strong> you played {label(play.cardPlayed)};
                    {" "}{play.betterCards.map(label).join(" / ")} was the play ({play.tricksLost} trick{play.tricksLost === 1 ? "" : "s"}).
                    {play.commentary ? <><br /><span className="dim">{play.commentary}</span></> : null}
                  </li>
                ))}
              </ul>
            </>
          )}
          {complete && yourMistakes.length === 0 && (
            <p className="small">Clean defence — every West card matched the double-dummy best.</p>
          )}
        </aside>
      </div>
    </>
  );
}
