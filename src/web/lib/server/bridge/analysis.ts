import "server-only";
// Trick-by-trick "what should you have played" analysis for a completed
// deal — the real double-dummy counterpart to decisionPoint.ts's single
// hand-authored finesse check. Replays the actual play log with the
// existing engine (playEngine.ts — the same follow-suit/trick-winner
// rules already used to run the live deal, not a second implementation of
// them) and, at every point one of the scored seats faces a real choice,
// asks the solver what the best card actually was. The scored seats
// default to the two hands the placement learner controls (declarer +
// dummy); the defence trainer passes the two defenders via `opts.seats`.
//
// Genuinely slow relative to the rest of this app (a few hundred ms for
// the very first, full-deal solve; tens of ms once the hand has thinned
// out — see doubleDummy.ts's own comment) — up to ~20 solve_board calls
// for a full 13-trick deal, so a complete analysis can take real
// wall-clock seconds. Callers should treat this as an on-demand, cached
// computation (see learnerQuiz/service.ts), never something run inline
// on every state read.
import { solveBoard } from "./doubleDummy";
import { applyPlay, initPlayState } from "./playEngine";
import { explainMistake } from "./commentary";
import { enrichWithLlmCommentary } from "./llmCommentary";
import { classifyMistake } from "./mistakeThemes";
import type { Card, Deal, Seat, Trick } from "./types";
import { cardKey } from "./types";

export interface TrickPlayAnalysis {
  trickNumber: number; // 1-13
  seat: Seat;
  handRole: "dummy" | "declarer" | "defender";
  cardPlayed: Card;
  /** Tricks declarer's side could still take from this exact position onward, playing the actual card. */
  actualTricksRemaining: number;
  /** The best any legal card could do from this exact position. */
  bestTricksRemaining: number;
  wasOptimal: boolean;
  /** bestTricksRemaining - actualTricksRemaining; 0 when wasOptimal. */
  tricksLost: number;
  /** The card(s) that actually achieve bestTricksRemaining — empty when wasOptimal (nothing to point to instead). */
  betterCards: Card[];
  /** Grounded, rule-based prose explaining why this play was wrong and what it cost — see commentary.ts. Only present when !wasOptimal. */
  commentary?: string;
  /** Zero, one or two mistake-theme slugs (mistakeThemes.ts) — the improvement engine aggregates these across every deal. Only present when !wasOptimal. */
  themes?: string[];
}

export interface DealAnalysis {
  plays: TrickPlayAnalysis[];
  /** Sum of every play's tricksLost — a single "how far from perfect" number for the whole deal. 0 means every N/S decision was double-dummy optimal. */
  totalTricksLost: number;
}

/** Every card in `candidates` tied for the top tricksRemaining score. */
function bestCandidates(candidates: { card: Card; tricksRemaining: number }[]): { cards: Card[]; score: number } {
  const score = Math.max(...candidates.map((c) => c.tricksRemaining));
  return { cards: candidates.filter((c) => c.tricksRemaining === score).map((c) => c.card), score };
}

/**
 * Analyzes a completed deal's actual play against the double-dummy
 * optimum at every North/South decision point. `tricks` must be the
 * deal's full, completed 13-trick play log (PlacementAssessment's own
 * `tricks`, already public — this never touches East/West's hidden
 * hands beyond what solve_board itself needs, and only after the deal
 * is over).
 */
export async function analyzeDeal(
  deal: Deal,
  tricks: Trick[],
  opts: { seats?: readonly Seat[] } = {},
): Promise<DealAnalysis> {
  // Which seats' decisions to score. The default is the two hands the
  // placement learner controls (declarer + dummy); the defence trainer
  // passes the two defenders instead.
  const scored = new Set<Seat>(opts.seats ?? ["N", "S"]);
  const roleOf = (seat: Seat): TrickPlayAnalysis["handRole"] =>
    seat === deal.contract.declarer ? "declarer" : seat === deal.dummy ? "dummy" : "defender";
  const state = initPlayState(deal);
  const plays: TrickPlayAnalysis[] = [];
  const strain = deal.contract.strain;

  for (let trickNumber = 1; trickNumber <= tricks.length; trickNumber++) {
    const trick = tricks[trickNumber - 1];
    for (const { seat, card } of trick.cards) {
      if (scored.has(seat)) {
        const leader = state.currentTrick.length ? state.currentTrick[0].seat : (seat as Seat);
        const candidates = await solveBoard(state.remainingHands, strain, leader, state.currentTrick);
        const actual = candidates.find((c) => cardKey(c.card) === cardKey(card));
        if (!actual) {
          throw new Error(`analyzeDeal: played card ${cardKey(card)} (trick ${trickNumber}, seat ${seat}) was not among the solver's legal candidates — deal/play-log inconsistency`);
        }
        const { cards: bestCards, score: best } = bestCandidates(candidates);
        const wasOptimal = actual.tricksRemaining >= best;
        plays.push({
          trickNumber,
          seat,
          handRole: roleOf(seat),
          cardPlayed: card,
          actualTricksRemaining: actual.tricksRemaining,
          bestTricksRemaining: best,
          wasOptimal,
          tricksLost: wasOptimal ? 0 : best - actual.tricksRemaining,
          betterCards: wasOptimal ? [] : bestCards,
        });
      }
      applyPlay(state, deal, seat, card);
    }
  }

  for (const play of plays) {
    if (!play.wasOptimal) {
      play.commentary = explainMistake(deal, tricks, play);
      play.themes = classifyMistake(deal, tricks, play);
    }
  }
  // Optional enrichment — overwrites the rule-based prose above with
  // richer LLM-written explanations when ANTHROPIC_API_KEY is set; a
  // no-op (every play keeps its rule-based commentary) otherwise or on
  // any failure. See llmCommentary.ts's own comment.
  await enrichWithLlmCommentary(deal, tricks, plays);

  return { plays, totalTricksLost: plays.reduce((sum, p) => sum + p.tricksLost, 0) };
}
