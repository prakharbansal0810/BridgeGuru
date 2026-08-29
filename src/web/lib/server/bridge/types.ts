export type Suit = "S" | "H" | "D" | "C";
export type Rank = 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14;
export type Seat = "N" | "E" | "S" | "W";
export interface Card { suit: Suit; rank: Rank }
export interface TrickCard { seat: Seat; card: Card }
export interface Trick { leader: Seat; cards: TrickCard[]; winner?: Seat }
export interface Contract { level: 1 | 2 | 3 | 4 | 5 | 6 | 7; strain: Suit | "NT"; declarer: Seat }
export type DecisionPoint =
  | { type: "finesse"; suit: Suit }
  | { type: "follow_suit"; suit: Suit; seat: "N" | "S" }
  | { type: "establish_suit"; suit: Suit }
  | { type: "defensive_signal"; suit: Suit; leader: "N" | "S"; signalSeat: "N" | "S"; preferredRank: Rank }
  // Guided-defence opening lead: the learner-controlled opening leader's
  // first card to trick one must be exactly this suit + rank.
  | { type: "opening_lead"; suit: Suit; rank: Rank; seat: "N" | "S" };
export interface Deal {
  hands: Record<Seat, Card[]>;
  contract: Contract;
  dummy: Seat;
  openingLeader: Seat;
  decisionPoint: DecisionPoint;
}

export const SUITS: readonly Suit[] = ["S", "H", "D", "C"];
export const SEATS: readonly Seat[] = ["N", "E", "S", "W"];
export function nextSeat(seat: Seat): Seat { return SEATS[(SEATS.indexOf(seat) + 1) % 4]; }
export function cardKey(card: Card): string { return `${card.suit}${card.rank}`; }
export function makeDeck(): Card[] {
  return SUITS.flatMap((suit) => Array.from({ length: 13 }, (_, index) => ({ suit, rank: (index + 2) as Rank })));
}
