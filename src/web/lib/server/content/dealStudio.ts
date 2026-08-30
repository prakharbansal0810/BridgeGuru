import "server-only";
// The instructor "synthetic deal" builder. Takes a full 52-card hand
// allocation plus a contract and declarer, checks it is a legal complete
// deal, asks the double-dummy solver whether the contract makes, and
// plays the deal out double-dummy so the instructor can step a class
// through the winning line. The result is stored on an animation `deal`
// scene (animationStudio.ts) and replayed by AnimationPlayer.

import { cardToken, fullDeckTokens, tokenToCard } from "@/lib/cardText";
import { HttpError } from "../http";
import { solveBoard } from "../bridge/doubleDummy";
import { ddBestCard } from "../bridge/dealGen";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves } from "../bridge/playEngine";
import type { Card, Contract, Deal, Rank, Seat } from "../bridge/types";
import { SEATS, nextSeat } from "../bridge/types";

export type DealStrain = "S" | "H" | "D" | "C" | "NT";

export interface DealPlayEntry {
  /** 1-13 */
  trick: number;
  seat: Seat;
  /** Canonical token, e.g. "♠K". */
  card: string;
}

export interface DealCheckpoint {
  /** Shown to the learner once this trick (1-12) is complete. */
  afterTrick: number;
  question: string;
  answer: string;
}

export interface AnimationDeal {
  hands: Record<Seat, string[]>;
  level: number; // 1-7; validated in validateAnimationDeal
  strain: DealStrain;
  declarer: Seat;
  /** Derived (LHO of declarer); stored so the player needn't recompute. */
  openingLeader: Seat;
  /** The double-dummy optimal line — 52 entries, or [] until the instructor builds it. */
  play: DealPlayEntry[];
  /** Tricks the declaring side takes on best play by everyone. 0 until built. */
  ddDeclarerTricks: number;
  checkpoints: DealCheckpoint[];
}

export interface BuildDealPlayInput {
  hands: Record<Seat, string[]>;
  level: number;
  strain: DealStrain;
  declarer: Seat;
}

export interface BuildDealPlayResult {
  play: DealPlayEntry[];
  ddDeclarerTricks: number;
  target: number;
  verdict: string;
  openingLeader: Seat;
}

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const STRAINS: readonly DealStrain[] = ["S", "H", "D", "C", "NT"];
const partnerOf = (seat: Seat): Seat => (({ N: "S", S: "N", E: "W", W: "E" }) as const)[seat];

function verdictFor(ddDeclarerTricks: number, level: number): { target: number; verdict: string } {
  const target = 6 + level;
  const diff = ddDeclarerTricks - target;
  const verdict = diff === 0 ? "makes exactly" : diff > 0 ? `makes +${diff}` : `${-diff} down`;
  return { target, verdict };
}

/**
 * Parse and fully validate a 52-card allocation. Throws HttpError(400)
 * with a specific, human message on the first problem found.
 */
function parseHands(handTokens: Record<Seat, string[]>): Record<Seat, Card[]> {
  const owner = new Map<string, Seat>();
  const hands = { N: [], E: [], S: [], W: [] } as Record<Seat, Card[]>;

  for (const seat of SEATS) {
    for (const raw of handTokens[seat] ?? []) {
      const parsed = tokenToCard(raw);
      if (!parsed) throw new HttpError(400, `"${raw}" in ${SEAT_NAME[seat]}'s hand is not a card`);
      const key = `${parsed.suit}${parsed.value}`;
      const existing = owner.get(key);
      if (existing) {
        throw new HttpError(400, `The ${cardToken(parsed.suit, parsed.value)} is in both ${SEAT_NAME[existing]}'s and ${SEAT_NAME[seat]}'s hands`);
      }
      owner.set(key, seat);
      hands[seat].push({ suit: parsed.suit, rank: parsed.value as Rank });
    }
  }

  if (owner.size < 52) {
    const missing = fullDeckTokens().filter((token) => {
      const card = tokenToCard(token)!;
      return !owner.has(`${card.suit}${card.value}`);
    });
    throw new HttpError(400, `${missing.length} card${missing.length === 1 ? "" : "s"} not yet dealt: ${missing.join(" ")}`);
  }

  const wrong = SEATS.find((seat) => hands[seat].length !== 13);
  if (wrong) throw new HttpError(400, `${SEAT_NAME[wrong]} has ${hands[wrong].length} cards, not 13`);

  return hands;
}

function assertContract(level: number, strain: DealStrain, declarer: Seat): asserts level is Contract["level"] {
  if (!Number.isInteger(level) || level < 1 || level > 7) throw new HttpError(400, "The contract level must be 1–7");
  if (!STRAINS.includes(strain)) throw new HttpError(400, "The contract strain must be ♠ ♥ ♦ ♣ or NT");
  if (!SEATS.includes(declarer)) throw new HttpError(400, "Choose a declarer (N, E, S or W)");
}

function buildDeal(hands: Record<Seat, Card[]>, level: Contract["level"], strain: DealStrain, declarer: Seat): Deal {
  return {
    hands,
    contract: { level, strain: strain as Contract["strain"], declarer },
    dummy: partnerOf(declarer),
    openingLeader: nextSeat(declarer),
    // Filler — the demo play-out and par solve never read this; only
    // analyzeDeal (which this module does not call) needs a real one.
    decisionPoint: { type: "finesse", suit: strain === "NT" ? "S" : (strain as Card["suit"]) },
  };
}

/** Double-dummy: play the whole deal out, every seat maximising its own side's tricks. */
async function optimalLine(deal: Deal): Promise<DealPlayEntry[]> {
  const state = initPlayState(deal);
  const play: DealPlayEntry[] = [];
  for (let step = 0; step < 52 && !isHandComplete(state); step++) {
    const seat = state.turn;
    const legal = legalMoves(state.remainingHands[seat], state.currentTrick);
    const card = legal.length === 1 ? legal[0] : await ddBestCard(deal, state);
    const trick = state.tricks.length + 1;
    applyPlay(state, deal, seat, card);
    play.push({ trick, seat, card: cardToken(card.suit, card.rank) });
  }
  return play;
}

export async function buildDealPlay(input: BuildDealPlayInput): Promise<BuildDealPlayResult> {
  assertContract(input.level, input.strain, input.declarer);
  const hands = parseHands(input.hands);
  const deal = buildDeal(hands, input.level as Contract["level"], input.strain, input.declarer);

  const leadCandidates = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  const bestDefence = Math.max(...leadCandidates.map((candidate) => candidate.tricksRemaining));
  const ddDeclarerTricks = 13 - bestDefence;

  const play = await optimalLine(deal);
  const { target, verdict } = verdictFor(ddDeclarerTricks, input.level);
  return { play, ddDeclarerTricks, target, verdict, openingLeader: deal.openingLeader };
}

/**
 * Structural + legality check for a `deal` scene inside a saved animation
 * document. Cheap (no solver): confirms the 52-card allocation and that
 * the stored play-through still replays legally against those hands.
 */
export function validateAnimationDeal(deal: unknown): void {
  if (!deal || typeof deal !== "object") throw new HttpError(400, "A deal scene needs a built deal");
  const value = deal as AnimationDeal;
  assertContract(value.level, value.strain, value.declarer);
  const hands = parseHands(value.hands);

  if (nextSeat(value.declarer) !== value.openingLeader) {
    throw new HttpError(400, "The opening leader must be the player to declarer's left");
  }

  if (!Array.isArray(value.play) || value.play.length === 0) {
    throw new HttpError(400, "Build the play-through before saving this deal scene");
  }
  if (value.play.length !== 52) throw new HttpError(400, "A deal play-through must be a full 52 cards");

  const level = value.level as Contract["level"];
  const engineDeal = buildDeal(hands, level, value.strain, value.declarer);
  const state = initPlayState(engineDeal);
  for (const entry of value.play) {
    const parsed = tokenToCard(entry.card);
    if (!parsed) throw new HttpError(400, `The play-through contains "${entry.card}", which is not a card`);
    try {
      applyPlay(state, engineDeal, state.turn, { suit: parsed.suit, rank: parsed.value as Rank });
    } catch (error) {
      if (error instanceof IllegalPlayError) {
        throw new HttpError(400, "The saved play-through no longer matches these hands — rebuild it");
      }
      throw error;
    }
  }
  if (!isHandComplete(state)) throw new HttpError(400, "The play-through does not finish the deal — rebuild it");

  if (!Number.isFinite(value.ddDeclarerTricks) || value.ddDeclarerTricks < 0 || value.ddDeclarerTricks > 13) {
    throw new HttpError(400, "The deal's double-dummy result is out of range");
  }

  if (!Array.isArray(value.checkpoints)) throw new HttpError(400, "checkpoints must be a list");
  if (value.checkpoints.length > 8) throw new HttpError(400, "A deal scene can hold at most 8 checkpoint questions");
  for (const checkpoint of value.checkpoints) {
    if (!Number.isInteger(checkpoint.afterTrick) || checkpoint.afterTrick < 1 || checkpoint.afterTrick > 12) {
      throw new HttpError(400, "Each checkpoint must fire after trick 1–12");
    }
    if (!checkpoint.question?.trim()) throw new HttpError(400, "Each checkpoint needs a question");
    if (checkpoint.question.length > 300) throw new HttpError(400, "Checkpoint questions are limited to 300 characters");
    if (!checkpoint.answer?.trim()) throw new HttpError(400, "Each checkpoint needs an answer");
    if (checkpoint.answer.length > 600) throw new HttpError(400, "Checkpoint answers are limited to 600 characters");
  }
}
