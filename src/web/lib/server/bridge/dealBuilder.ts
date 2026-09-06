import type { Card, Contract, Deal, DecisionPoint, Rank, Seat, Suit } from "./types";
import { cardKey, makeDeck, SEATS, SUITS } from "./types";
import { solveBoard } from "./doubleDummy";

function shuffle<T>(values: T[], random: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [values[i], values[j]] = [values[j], values[i]]; }
  return values;
}

function buildFinesseDeal(suit: typeof SUITS[number], random: () => number): Deal {
  const lows = shuffle<Rank>([2, 3, 4, 5, 6], random);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  hands.S.push({ suit, rank: 14 }, { suit, rank: 12 }, { suit, rank: lows[0] });
  hands.N.push({ suit, rank: lows[1] }, { suit, rank: lows[2] });
  const used = new Set([...hands.S, ...hands.N].map(cardKey));
  const suitRemainder = shuffle(makeDeck().filter((card) => card.suit === suit && !used.has(cardKey(card))), random);
  hands.E.push(...suitRemainder.slice(0, 4)); hands.W.push(...suitRemainder.slice(4));
  const rest = shuffle(makeDeck().filter((card) => card.suit !== suit), random);
  const needs: Record<Seat, number> = { S: 10, N: 11, E: 9, W: 9 };
  let cursor = 0;
  for (const seat of ["S", "N", "E", "W"] as Seat[]) { hands[seat].push(...rest.slice(cursor, cursor + needs[seat])); cursor += needs[seat]; }
  for (const seat of Object.keys(hands) as Seat[]) hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  return { hands, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint: { type: "finesse", suit } };
}

const mkCard = (suit: Suit, rank: Rank): Card => ({ suit, rank });

/**
 * A 3NT count-and-establish placement deal. Declarer (South) has a long
 * decision suit headed by A-K that must be developed by driving out the
 * missing Q-J-T, plus an outside ace to win the opening lead so South is on
 * lead for the key decision. `evaluateDecisionPoint` grades whether South's
 * first lead is that long suit (establish_suit) — the concrete habit taught
 * by `count-winners-losers-v1`. Procedurally dealt fresh every attempt; the
 * honour skeleton is forced, everything else shuffled, so no two look alike.
 */
function buildEstablishmentDeal(decisionSuit: Suit, random: () => number): Deal {
  const others = SUITS.filter((s) => s !== decisionSuit);
  const entrySuit = others[Math.floor(random() * others.length)];
  const fillerSuits = others.filter((s) => s !== entrySuit);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };

  // decision suit: S = A K + 3 low, N = 2 low, E = Q + 2 low, W = J T + 1 low
  const dLows = shuffle(makeDeck().filter((c) => c.suit === decisionSuit && c.rank <= 9), random).map((c) => c.rank);
  hands.S.push(mkCard(decisionSuit, 14), mkCard(decisionSuit, 13), mkCard(decisionSuit, dLows[0]), mkCard(decisionSuit, dLows[1]), mkCard(decisionSuit, dLows[2]));
  hands.N.push(mkCard(decisionSuit, dLows[3]), mkCard(decisionSuit, dLows[4]));
  hands.E.push(mkCard(decisionSuit, 12), mkCard(decisionSuit, dLows[5]), mkCard(decisionSuit, dLows[6]));
  hands.W.push(mkCard(decisionSuit, 11), mkCard(decisionSuit, 10), mkCard(decisionSuit, dLows[7]));

  // entry suit: S = A, N = K + 1 low, E = 4 low, W = 6 low (so West's longest
  // is the entry suit and the automated opening lead attacks it into South's ace)
  const eLows = shuffle(makeDeck().filter((c) => c.suit === entrySuit && c.rank <= 12), random).map((c) => c.rank);
  hands.S.push(mkCard(entrySuit, 14));
  hands.N.push(mkCard(entrySuit, 13), mkCard(entrySuit, eLows[0]));
  hands.E.push(...eLows.slice(1, 5).map((r) => mkCard(entrySuit, r)));
  hands.W.push(...eLows.slice(5, 11).map((r) => mkCard(entrySuit, r)));

  // fillers: dummy takes the 9 weakest so it never has a tempting side suit,
  // then the rest shuffled to S:7 E:6 W:4
  const fillers = shuffle(makeDeck().filter((c) => fillerSuits.includes(c.suit)), random).sort((a, b) => a.rank - b.rank);
  hands.N.push(...fillers.slice(0, 9));
  const rest = shuffle(fillers.slice(9), random);
  const needs: Record<"S" | "E" | "W", number> = { S: 7, E: 6, W: 4 };
  let cur = 0;
  for (const seat of ["S", "E", "W"] as const) { hands[seat].push(...rest.slice(cur, cur + needs[seat])); cur += needs[seat]; }

  for (const seat of SEATS) hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  return { hands, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint: { type: "establish_suit", suit: decisionSuit } };
}

/** A defender (E/W) holding a long, ace-headed side suit could run it before
 *  declarer ever gets in — an unfair placement deal. Cheap to detect and reshuffle. */
function defenderHasRunningSuit(deal: Deal): boolean {
  for (const seat of ["E", "W"] as Seat[]) {
    for (const suit of SUITS) {
      const held = deal.hands[seat].filter((c) => c.suit === suit);
      if (held.length >= 5 && held.some((c) => c.rank === 14)) return true;
    }
  }
  return false;
}

export type PlacementDealDifficulty = "foundation" | "developing" | "advanced";

export function buildPlacementDeal(difficulty: PlacementDealDifficulty = "developing"): Deal {
  const suit = SUITS[Math.floor(Math.random() * SUITS.length)];
  if (difficulty === "foundation") {
    for (let attempt = 0; attempt < 20; attempt++) {
      const deal = buildEstablishmentDeal(suit, Math.random);
      if (!defenderHasRunningSuit(deal)) return deal;
    }
    return buildEstablishmentDeal(suit, Math.random);
  }
  return buildFinesseDeal(suit, Math.random);
}

/** Double-dummy tricks the declaring side can take with the opening leader on lead. */
async function declarerDoubleDummyTricks(deal: Deal): Promise<number> {
  const candidates = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  // `tricksRemaining` here = tricks the opening leader's side (the defenders) take.
  return 13 - Math.max(...candidates.map((c) => c.tricksRemaining));
}

/**
 * `buildPlacementDeal` forces a teaching skeleton but does not verify the
 * *whole* deal is winnable — the randomly-dealt filler suits can occasionally
 * hand the defenders enough fast tricks to defeat 3NT before declarer ever
 * gets going. This wrapper re-rolls until the contract is sound:
 *
 *  - `foundation` (count-and-establish): must make 3NT double-dummy exactly
 *    or better — the establishment line always works, so a defeated deal is
 *    pure bad luck in the fillers and there is no reason to keep it.
 *  - `developing` / `advanced` (finesse): allowed to be one trick light
 *    double-dummy, because a correctly-taken finesse that loses to an
 *    offside king is a legitimate result the learner should still meet.
 *
 * Bounded; falls through to the last attempt rather than spinning forever.
 */
export async function buildMakeablePlacementDeal(
  difficulty: PlacementDealDifficulty = "developing",
): Promise<Deal> {
  const allowedShortfall = difficulty === "foundation" ? 0 : 1;
  let deal = buildPlacementDeal(difficulty);
  for (let attempt = 0; attempt < 16; attempt++) {
    const target = 6 + deal.contract.level;
    if ((await declarerDoubleDummyTricks(deal)) >= target - allowedShortfall) return deal;
    deal = buildPlacementDeal(difficulty);
  }
  return deal;
}

function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6D2B79F5;
    let mixed = value;
    mixed = Math.imul(mixed ^ mixed >>> 15, mixed | 1);
    mixed ^= mixed + Math.imul(mixed ^ mixed >>> 7, mixed | 61);
    return ((mixed ^ mixed >>> 14) >>> 0) / 4294967296;
  };
}

interface AuthoredDealDefinition {
  seed: number;
  forced: Partial<Record<Seat,Card[]>>;
  contract: Contract;
  dummy: Seat;
  openingLeader: Seat;
  decisionPoint: DecisionPoint;
}

/**
 * Builds a full deterministic deal around the cards an authored teaching
 * position requires. The definition is intentionally serialisable and
 * independent of persistence, so the same version can later move behind a
 * content service without changing the play engine or stored assignment.
 */
function buildAuthoredDeal(definition: AuthoredDealDefinition): Deal {
  const hands:Record<Seat,Card[]>={N:[],E:[],S:[],W:[]};
  const used=new Set<string>();
  for(const seat of SEATS){
    for(const card of definition.forced[seat]??[]){
      const key=cardKey(card);
      if(used.has(key))throw new Error(`Authored deal repeats ${key}`);
      if(hands[seat].length>=13)throw new Error(`Authored deal overfills ${seat}`);
      used.add(key);hands[seat].push(card);
    }
  }
  const remainder=shuffle(makeDeck().filter(card=>!used.has(cardKey(card))),seededRandom(definition.seed));
  let cursor=0;
  while(cursor<remainder.length){
    for(const seat of SEATS){
      if(hands[seat].length<13&&cursor<remainder.length)hands[seat].push(remainder[cursor++]);
    }
  }
  for(const seat of SEATS){
    if(hands[seat].length!==13)throw new Error(`Authored deal leaves ${seat} with ${hands[seat].length} cards`);
    hands[seat].sort((a,b)=>SUITS.indexOf(a.suit)-SUITS.indexOf(b.suit)||b.rank-a.rank);
  }
  return{hands,contract:definition.contract,dummy:definition.dummy,openingLeader:definition.openingLeader,decisionPoint:definition.decisionPoint};
}

const card=(suit:Suit,rank:Rank):Card=>({suit,rank});

/** Immutable authored practice deal behind the version id `finesse-basic-v1`. */
export function buildFinessePracticeDeal(): Deal {
  return buildFinesseDeal("S", seededRandom(0xB12D6E));
}

/** Immutable authored practice deal behind `follow-suit-basic-v1`. */
export function buildFollowingSuitPracticeDeal():Deal{
  return buildAuthoredDeal({seed:0xF01105,forced:{W:[card("H",2)],N:[card("H",7),card("H",4)],E:[card("H",3)],S:[card("H",14)]},contract:{level:1,strain:"NT",declarer:"S"},dummy:"N",openingLeader:"W",decisionPoint:{type:"follow_suit",suit:"H",seat:"N"}});
}

/** Immutable authored practice deal behind `declarer-plan-winners-v1`. */
export function buildDeclarerPlanningPracticeDeal():Deal{
  return buildAuthoredDeal({seed:0xDEC1A2,forced:{W:[card("C",2)],N:[card("C",3),card("D",14),card("D",13),card("D",12),card("D",11)],E:[card("C",4)],S:[card("C",14),card("D",5),card("D",4),card("D",3),card("D",2)]},contract:{level:3,strain:"NT",declarer:"S"},dummy:"N",openingLeader:"W",decisionPoint:{type:"establish_suit",suit:"D"}});
}

/** Immutable guided-partnership deal behind `defensive-signal-basic-v1`. */
export function buildDefensiveSignalPracticeDeal():Deal{
  return buildAuthoredDeal({seed:0xDEF305,forced:{S:[card("S",14)],W:[card("S",3)],N:[card("S",9),card("S",2)],E:[card("S",4)]},contract:{level:3,strain:"NT",declarer:"E"},dummy:"W",openingLeader:"S",decisionPoint:{type:"defensive_signal",suit:"S",leader:"S",signalSeat:"N",preferredRank:9}});
}

// ---------------------------------------------------------------------------
// Reviewable deal specs — the authoring format
//
// An instructor / content reviewer supplies four hands written the way
// bridge players already write them ("AK4 AQ5 A73 6532" = ♠A K 4 · ♥A Q 5 ·
// ♦A 7 3 · ♣6 5 3 2, always in S‑H‑D‑C order), a contract, and the one
// teaching decision. `defineDeal` parses and fully validates it; nothing
// else in the pipeline changes. `bothSides` turns any such deal into a
// Both Sides drill automatically — the SAME 52 cards, seats rotated so the
// learner's partnership now holds what the opponents held, with a
// defensive decision for the other side.
// ---------------------------------------------------------------------------

const RANK_CHARS: Record<string, Rank> = { A: 14, K: 13, Q: 12, J: 11, T: 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2 };

/** "AK4 AQ5 A73 6532" -> Card[] (four groups, S H D C order; "10" or "T" both accepted). */
export function parseHand(spec: string): Card[] {
  const groups = spec.trim().split(/\s+/);
  if (groups.length !== 4) throw new Error(`A hand needs four suit groups in S H D C order: "${spec}"`);
  const suits: Suit[] = ["S", "H", "D", "C"];
  const cards: Card[] = [];
  groups.forEach((group, index) => {
    for (const ch of group.replace(/10/g, "T")) {
      const rank = RANK_CHARS[ch.toUpperCase()];
      if (!rank) throw new Error(`Unknown card rank "${ch}" in "${spec}"`);
      cards.push({ suit: suits[index], rank });
    }
  });
  return cards;
}

export interface DealSpec {
  hands: Record<Seat, string>;
  contract: Contract;
  dummy: Seat;
  openingLeader: Seat;
  decisionPoint: DecisionPoint;
}

/** Parse + fully validate a reviewed deal spec into a playable Deal. Throws
 *  a clear message on any malformed hand so a bad spec never reaches play. */
export function defineDeal(spec: DealSpec): Deal {
  const hands = Object.fromEntries(SEATS.map((seat) => [seat, parseHand(spec.hands[seat])])) as Record<Seat, Card[]>;
  const all = SEATS.flatMap((seat) => hands[seat]);
  if (all.length !== 52) throw new Error(`Deal has ${all.length} cards, not 52`);
  if (new Set(all.map(cardKey)).size !== 52) throw new Error("Deal repeats a card");
  for (const seat of SEATS) {
    if (hands[seat].length !== 13) throw new Error(`${seat} holds ${hands[seat].length} cards, not 13`);
    hands[seat].sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  }
  return { hands, contract: spec.contract, dummy: spec.dummy, openingLeader: spec.openingLeader, decisionPoint: spec.decisionPoint };
}

// The learner's partnership is always North/South in this app. This rotation
// keeps partnerships intact ({N,S} <-> {E,W}) so "the other side" means the
// learner now holds the cards the opponents held, against the same contract.
const OTHER_SIDE: Record<Seat, Seat> = { N: "E", E: "N", S: "W", W: "S" };

/**
 * The Both Sides mirror of `base`: identical 52 cards, seats rotated so the
 * learner (N/S) plays what the opponents held. `defence` is the defensive
 * decision the learner now faces from the other seats. No play-engine
 * change — only the seat labels move.
 */
export function bothSides(base: Deal, defence: DecisionPoint): Deal {
  const hands = Object.fromEntries(SEATS.map((seat) => [seat, base.hands[OTHER_SIDE[seat]]])) as Record<Seat, Card[]>;
  return {
    hands,
    contract: { ...base.contract, declarer: OTHER_SIDE[base.contract.declarer] },
    dummy: OTHER_SIDE[base.dummy],
    openingLeader: OTHER_SIDE[base.openingLeader],
    decisionPoint: defence,
  };
}

const BOTH_SIDES_FINESSE_SPEC: DealSpec = {
  hands: {
    S: "AK4 AQ5 A73 6532",
    N: "QJ3 762 KQ42 A87",
    E: "1098 K93 J1098 KQ4",
    W: "7652 J1084 65 J109",
  },
  contract: { level: 3, strain: "NT", declarer: "S" },
  dummy: "N",
  openingLeader: "W",
  decisionPoint: { type: "finesse", suit: "H" },
};

/** `both-sides-finesse-declare-v1` — you are declarer; take the heart finesse. */
export function buildBothSidesFinesseDeclareDeal(): Deal {
  return defineDeal(BOTH_SIDES_FINESSE_SPEC);
}

/** `both-sides-finesse-defend-v1` — the same 52 cards; now you defend, and the
 *  reviewed opening lead is fourth-highest of your longest, strongest suit. */
export function buildBothSidesFinesseDefendDeal(): Deal {
  return bothSides(defineDeal(BOTH_SIDES_FINESSE_SPEC), { type: "opening_lead", suit: "H", rank: 4, seat: "S" });
}

/**
 * `finesse-repeat-v1` — finesse ladder rung 2. South holds A‑Q‑T of hearts
 * opposite three low in dummy; the king and one guard sit with East, so the
 * finesse must be taken twice, and the entries to repeat it must be counted.
 * Graded on the same moment as the basic finesse (South plays the queen when
 * dummy leads the suit low).
 */
export function buildRepeatedFinessePracticeDeal():Deal{
  return buildAuthoredDeal({seed:0xF14E55E,forced:{
    // A guaranteed dummy entry (♠A opposite ♠2) so the finesse can actually
    // be led from the right hand — the entry count is the point of the rung.
    S:[card("H",14),card("H",12),card("H",10),card("H",3),card("H",2),card("S",2)],
    N:[card("H",9),card("H",8),card("H",7),card("S",14)],
    E:[card("H",13),card("H",6),card("H",5),card("H",4)],
    W:[card("H",11)],
  },contract:{level:3,strain:"NT",declarer:"S"},dummy:"N",openingLeader:"W",decisionPoint:{type:"finesse",suit:"H"}});
}

/**
 * `opening-lead-sequence-v1` — opening-leads ladder rung 1, guided defence.
 * South is on lead against 3NT with K‑Q‑J of spades; the reviewed lead is
 * the top of that touching sequence. The learner controls South (the
 * opening leader) and North.
 */
export function buildOpeningLeadSequencePracticeDeal():Deal{
  return buildAuthoredDeal({seed:0x09E27EAD,forced:{
    S:[card("S",13),card("S",12),card("S",11)],
    N:[card("S",4),card("S",3)],
    E:[card("S",14),card("S",2)],
    W:[card("S",10),card("S",9),card("S",8),card("S",7)],
  },contract:{level:3,strain:"NT",declarer:"E"},dummy:"W",openingLeader:"S",decisionPoint:{type:"opening_lead",suit:"S",rank:13,seat:"S"}});
}

/**
 * `count-winners-notrump-v1` — counting ladder rung 1. Seven top tricks in
 * 3NT and a club suit (A‑K opposite Q) that yields two more once the missing
 * J‑T‑9 are driven out. Graded as an establish decision: the learner's first
 * lead from the declaring side must be the club suit.
 */
export function buildCountWinnersPracticeDeal():Deal{
  return buildAuthoredDeal({seed:0xC0117E55,forced:{
    S:[card("C",14),card("C",13),card("C",5),card("C",4),card("C",3)],
    N:[card("C",12),card("C",6),card("C",2)],
    E:[card("C",11),card("C",10)],
    W:[card("C",9),card("C",8),card("C",7)],
  },contract:{level:3,strain:"NT",declarer:"S"},dummy:"N",openingLeader:"W",decisionPoint:{type:"establish_suit",suit:"C"}});
}
