import type { Card, Contract, Deal, DecisionPoint, Rank, Seat, Suit } from "./types";
import { cardKey, makeDeck, SEATS, SUITS } from "./types";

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

export function buildPlacementDeal(): Deal {
  return buildFinesseDeal(SUITS[Math.floor(Math.random() * SUITS.length)], Math.random);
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
