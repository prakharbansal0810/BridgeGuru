import "server-only";
import { applyPlay, initPlayState, isHandComplete, legalMoves, type PlayState } from "./playEngine";
import { chooseAutomatedCard } from "./defenseBot";
import { solveBoard } from "./doubleDummy";
import { cardKey, SEATS, SUITS, type Card, type Deal, type Seat, type Suit, type TrickCard } from "./types";

// A reusable "play this whole deal as declarer" engine, stateless like the
// guest daily deal: the caller holds the play log, the server rebuilds the
// position, validates the move, and drives every non-learner seat. The
// learner controls declarer + dummy; the two defenders are the automated
// bot. Scored against double-dummy par. Backs the defence trainer's
// Both-Sides follow-up and the declarer rush mode.
//
// Constraint: declarer must be North or South (so the defenders are East
// and West, which is all `chooseAutomatedCard` knows). Every deal this
// engine is pointed at is built that way.

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit | "NT", string> = { S: "♠", H: "♥", D: "♦", C: "♣", NT: "NT" };

export interface SoloDeclarerState {
  status: "in_progress" | "complete";
  contract: string;
  /** Seats the learner plays from — [declarer, dummy]. */
  youPlay: Seat[];
  declarer: Seat;
  dummy: Seat;
  parTricks: number;
  yourHand: Card[];
  dummyHand: Card[];
  tricks: PlayState["tricks"];
  currentTrick: TrickCard[];
  legalCardKeys: string[];
  turn: Seat | null;
  declarerWon: number;
  defenceWon: number;
  tricksPlayed: number;
  tricksMade: number | null;
  beatContract: boolean | null;
  playLog: TrickCard[];
}

export const soloContractLabel = (deal: Deal): string =>
  `${deal.contract.level}${SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`;

export function assertDeclarerNS(deal: Deal): void {
  if (deal.contract.declarer !== "N" && deal.contract.declarer !== "S") {
    throw new Error(`soloDeclarerPlay needs a N/S declarer, got ${deal.contract.declarer}`);
  }
}

export async function parTricksFor(deal: Deal): Promise<number> {
  const cands = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  return 13 - Math.max(...cands.map((c) => c.tricksRemaining));
}

function restore(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const p of playLog) applyPlay(state, deal, p.seat, p.card);
  return state;
}
const flatten = (state: PlayState): TrickCard[] => [...state.tricks.flatMap((t) => t.cards), ...state.currentTrick];

/** Advance the two defenders until it is the learner's (declarer or dummy) turn, or the hand ends. */
export function driveDefenders(deal: Deal, state: PlayState): void {
  const declarer = deal.contract.declarer;
  const dummy = deal.dummy;
  while (!isHandComplete(state) && state.turn !== declarer && state.turn !== dummy) {
    const seat = state.turn as "E" | "W";
    applyPlay(state, deal, seat, chooseAutomatedCard(seat, deal, state));
  }
}

export function publicSoloState(deal: Deal, playLog: TrickCard[], parTricks: number): SoloDeclarerState {
  const state = restore(deal, playLog);
  const complete = isHandComplete(state);
  const declarer = deal.contract.declarer;
  const dummy = deal.dummy;
  const declarerWon = state.tricks.filter((t) => t.winner === declarer || t.winner === dummy).length;
  const learnerTurn = !complete && (state.turn === declarer || state.turn === dummy);
  const tricksMade = complete ? declarerWon : null;
  const need = 6 + deal.contract.level;
  return {
    status: complete ? "complete" : "in_progress",
    contract: soloContractLabel(deal),
    youPlay: [declarer, dummy],
    declarer,
    dummy,
    parTricks,
    yourHand: complete ? deal.hands[declarer] : state.remainingHands[declarer],
    dummyHand: complete ? deal.hands[dummy] : state.remainingHands[dummy],
    tricks: state.tricks,
    currentTrick: state.currentTrick,
    legalCardKeys: learnerTurn ? legalMoves(state.remainingHands[state.turn], state.currentTrick).map(cardKey) : [],
    turn: complete ? null : state.turn,
    declarerWon,
    defenceWon: state.tricks.length - declarerWon,
    tricksPlayed: state.tricks.length,
    tricksMade,
    beatContract: complete ? declarerWon >= need : null,
    playLog: flatten(state),
  };
}

/** Fresh position: defenders lead / play to the first learner turn. */
export function openingSoloState(deal: Deal, parTricks: number): SoloDeclarerState {
  assertDeclarerNS(deal);
  const state = initPlayState(deal);
  driveDefenders(deal, state);
  return publicSoloState(deal, flatten(state), parTricks);
}

export class SoloPlayError extends Error {}

/**
 * Validate and apply one learner card (from declarer or dummy), then drive
 * the defenders. Returns the new public state. Throws SoloPlayError on any
 * illegal move or turn violation.
 */
export function applySoloCard(deal: Deal, priorLog: TrickCard[], seat: Seat, card: Card, parTricks: number): SoloDeclarerState {
  assertDeclarerNS(deal);
  const state = restore(deal, priorLog);
  if (isHandComplete(state)) throw new SoloPlayError("This deal is already complete");
  if (seat !== deal.contract.declarer && seat !== deal.dummy) throw new SoloPlayError("You can only play from your own hand or dummy");
  if (state.turn !== seat) throw new SoloPlayError(`It is ${SEAT_NAME[state.turn]}'s turn`);
  const held = state.remainingHands[seat];
  if (!held.some((c) => cardKey(c) === cardKey(card))) throw new SoloPlayError("That card is not in that hand");
  if (!legalMoves(held, state.currentTrick).some((c) => cardKey(c) === cardKey(card))) throw new SoloPlayError("You must follow suit");
  applyPlay(state, deal, seat, card);
  driveDefenders(deal, state);
  return publicSoloState(deal, flatten(state), parTricks);
}

/** Cheap structural check that a play log is a legal, in-order sequence for the deal. */
export function validateSoloLog(deal: Deal, playLog: unknown): TrickCard[] {
  if (!Array.isArray(playLog)) throw new SoloPlayError("Bad play log");
  const state = initPlayState(deal);
  for (const entry of playLog as TrickCard[]) {
    if (!entry || typeof entry !== "object") throw new SoloPlayError("Bad play-log entry");
    const { seat, card } = entry;
    if (!SEATS.includes(seat) || !card || !SUITS.includes(card.suit) || typeof card.rank !== "number") {
      throw new SoloPlayError("Bad play-log entry");
    }
    try {
      applyPlay(state, deal, seat, card);
    } catch {
      throw new SoloPlayError("Play log does not replay cleanly");
    }
  }
  return flatten(state);
}
