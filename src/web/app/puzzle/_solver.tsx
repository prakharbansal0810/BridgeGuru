"use client";

import { useCallback, useEffect, useState } from "react";
import { api, type BridgeCard, type PublicPuzzle } from "@/lib/api";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const keyOf = (c: BridgeCard) => `${c.suit}${c.rank}`;
const label = (c: BridgeCard) => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;
const red = (c: BridgeCard) => c.suit === "H" || c.suit === "D";
const keyLabel = (k: string) => `${SUIT_SYMBOL[k[0]]}${RANK_LABEL[+k.slice(1)] ?? k.slice(1)}`;
const bySuit = (cards: BridgeCard[]) => {
  const order = { S: 0, H: 1, D: 2, C: 3 } as const;
  return [...cards].sort((a, b) => order[a.suit] - order[b.suit] || b.rank - a.rank);
};

function Cards({ cards, legal, onPlay, busy }: {
  cards: BridgeCard[]; legal?: Set<string>; onPlay?: (c: BridgeCard) => void; busy?: boolean;
}) {
  return (
    <div className="puz-cards">
      {bySuit(cards).map((c) => {
        const playable = legal?.has(keyOf(c)) ?? false;
        return onPlay ? (
          <button key={keyOf(c)} className={`puz-card${red(c) ? " red-suit" : ""}`} disabled={busy || !playable} onClick={() => onPlay(c)}>
            {label(c)}
          </button>
        ) : (
          <span key={keyOf(c)} className={`puz-card is-static${red(c) ? " red-suit" : ""}`}>{label(c)}</span>
        );
      })}
    </div>
  );
}

export function PuzzleSolver({ slug, compact = false }: { slug: string; compact?: boolean }) {
  const [puzzle, setPuzzle] = useState<PublicPuzzle | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ correct: boolean; bestCards: string[]; tricksLost: number } | null>(null);

  useEffect(() => {
    api.puzzle(slug).then(setPuzzle, () => setError("This puzzle link isn't valid."));
  }, [slug]);

  const solve = useCallback((c: BridgeCard) => {
    if (busy || result) return;
    setBusy(true);
    api.solvePuzzle(slug, c).then(setResult, () => setError("Couldn't check that — try again.")).finally(() => setBusy(false));
  }, [slug, busy, result]);

  if (error) return <p className="puz-msg">{error}</p>;
  if (!puzzle) return <p className="puz-msg">Loading…</p>;

  const legal = new Set(puzzle.legalCardKeys);
  return (
    <div className={`puz${compact ? " is-compact" : ""}`}>
      <div className="puz-head">
        <strong>{puzzle.title}</strong>
        <span className="puz-contract">{puzzle.contract}</span>
      </div>
      <p className="puz-prompt">{puzzle.prompt}</p>

      {puzzle.dummy && (
        <div className="puz-row">
          <span className="puz-lab">Dummy · {puzzle.dummy.seat}</span>
          <Cards cards={puzzle.dummy.cards} />
        </div>
      )}
      {puzzle.currentTrick.length > 0 && (
        <div className="puz-row">
          <span className="puz-lab">Trick</span>
          <div className="puz-cards">
            {puzzle.currentTrick.map((tc, i) => (
              <span key={i} className={`puz-card is-static${red(tc.card) ? " red-suit" : ""}`}>{tc.seat[0]} {label(tc.card)}</span>
            ))}
          </div>
        </div>
      )}
      <div className="puz-row">
        <span className="puz-lab">You · {puzzle.seatLabel}</span>
        <Cards cards={puzzle.yourHand} legal={legal} onPlay={result ? undefined : solve} busy={busy} />
      </div>

      {result && (
        <p className={`puz-result ${result.correct ? "ok" : "bad"}`}>
          {result.correct
            ? "Correct — that's the double-dummy best."
            : `Not the best. ${result.bestCards.map(keyLabel).join(" / ")} keeps ${result.tricksLost} more trick${result.tricksLost === 1 ? "" : "s"}.`}
        </p>
      )}
      {puzzle.solveCount > 0 && (
        <p className="puz-stats">{puzzle.solvedCount}/{puzzle.solveCount} solved it</p>
      )}
    </div>
  );
}
