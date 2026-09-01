import { describe, expect, it } from "vitest";
import { cashRunAfter, explainMistake } from "@/lib/server/bridge/commentary";
import type { TrickPlayAnalysis } from "@/lib/server/bridge/analysis";
import { makeDeck, SEATS, cardKey, type Card, type Deal, type Seat, type Suit, type Trick } from "@/lib/server/bridge/types";

/**
 * Builds a full, valid 52-card deal: `required[seat]` cards are placed
 * exactly as given (used for whatever a test's trick(s) actually play or
 * needs a seat to hold/be void of), everything else is filled in
 * deterministically from the rest of the deck — skipping any suit listed
 * in `voidSuits[seat]` so a seat can be made genuinely void in a suit
 * without a filler card accidentally landing there.
 */
function buildDeal(
  required: Partial<Record<Seat, Card[]>>,
  voidSuits: Partial<Record<Seat, Suit[]>> = {},
  contract: Deal["contract"] = { level: 3, strain: "NT", declarer: "S" },
  openingLeader: Seat = "W"
): Deal {
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  const used = new Set<string>();
  for (const seat of SEATS) {
    for (const c of required[seat] ?? []) {
      hands[seat].push(c);
      used.add(cardKey(c));
    }
  }
  // A mutable pool, not a one-way pointer: a card skipped for one seat
  // (because it's void in that suit) must stay available for the next
  // seat, not be silently dropped.
  const pool = makeDeck().filter((c) => !used.has(cardKey(c)));
  for (const seat of SEATS) {
    const avoid = new Set(voidSuits[seat] ?? []);
    while (hands[seat].length < 13) {
      const idx = pool.findIndex((c) => !avoid.has(c.suit));
      if (idx === -1) throw new Error(`buildDeal: no non-void filler card left for ${seat}`);
      hands[seat].push(pool.splice(idx, 1)[0]);
    }
  }
  return { hands, contract, dummy: "N", openingLeader, decisionPoint: { type: "finesse", suit: "S" } };
}

function trick(leader: Seat, cards: [Seat, Card][], winner: Seat): Trick {
  return { leader, cards: cards.map(([seat, card]) => ({ seat, card })), winner };
}

/** "SPADES.HEARTS.DIAMONDS.CLUBS" PBN-style hand string, high rank first — same convention as tests/bridgeAnalysis.test.ts. */
function hand(pbnGroup: string): Card[] {
  const suits = ["S", "H", "D", "C"] as const;
  const groups = pbnGroup.split(".");
  const cards: Card[] = [];
  for (let i = 0; i < 4; i++) {
    for (const ch of groups[i]) {
      const rank = ch === "A" ? 14 : ch === "K" ? 13 : ch === "Q" ? 12 : ch === "J" ? 11 : ch === "T" ? 10 : Number(ch);
      cards.push({ suit: suits[i], rank: rank as Card["rank"] });
    }
  }
  return cards;
}

describe("cashRunAfter", () => {
  // `fromTrickNumber` is the mistake trick's own 1-based number — the scan
  // starts at that array *index*, i.e. the trick immediately following it
  // (index 1 == the 2nd trick == right after 1-based trick 1).
  // tricks[0] here stands in for "the mistake trick" itself and is never
  // scanned; tricks[1..] is what a run is actually counted over.
  const base: Trick[] = [
    trick("S", [["S", { suit: "S", rank: 5 }], ["W", { suit: "S", rank: 2 }], ["N", { suit: "S", rank: 3 }], ["E", { suit: "S", rank: 4 }]], "S"),
    trick("E", [["E", { suit: "H", rank: 9 }], ["S", { suit: "H", rank: 5 }], ["W", { suit: "H", rank: 6 }], ["N", { suit: "H", rank: 7 }]], "E"),
    trick("E", [["E", { suit: "H", rank: 8 }], ["S", { suit: "C", rank: 2 }], ["W", { suit: "H", rank: 3 }], ["N", { suit: "H", rank: 4 }]], "E"),
    trick("E", [["E", { suit: "S", rank: 2 }], ["S", { suit: "S", rank: 3 }], ["W", { suit: "S", rank: 4 }], ["N", { suit: "S", rank: 5 }]], "W"),
  ];

  it("counts a run of consecutive same-suit, same-pair wins right after the mistake trick", () => {
    expect(cashRunAfter(base, 1, "E/W", "H")).toBe(2);
  });
  it("stops counting once the led suit changes", () => {
    expect(cashRunAfter(base.slice(0, 3), 1, "E/W", "H")).toBe(2); // no 4th trick to break it
    expect(cashRunAfter(base, 2, "E/W", "H")).toBe(1); // starting one trick later: one H win, then the S trick breaks it
  });
  it("is zero when the very next trick is led in a different suit", () => {
    expect(cashRunAfter(base, 3, "E/W", "H")).toBe(0); // tricks[3] itself leads spades
  });
  it("stops if the winning pair changes even with the same suit led", () => {
    const differentPairWins: Trick[] = [
      trick("S", [["S", { suit: "S", rank: 5 }], ["W", { suit: "S", rank: 2 }], ["N", { suit: "S", rank: 3 }], ["E", { suit: "S", rank: 4 }]], "S"),
      trick("E", [["E", { suit: "H", rank: 2 }], ["S", { suit: "H", rank: 14 }], ["W", { suit: "H", rank: 3 }], ["N", { suit: "H", rank: 4 }]], "S"),
    ];
    expect(cashRunAfter(differentPairWins, 1, "E/W", "H")).toBe(0);
  });
});

describe("explainMistake", () => {
  it("explains an immediate trick loss: the opponents won, and the better card would have taken it", () => {
    const deal = buildDeal({
      W: [{ suit: "H", rank: 2 }],
      N: [{ suit: "H", rank: 3 }],
      E: [{ suit: "H", rank: 11 }], // J
      S: [{ suit: "H", rank: 4 }, { suit: "H", rank: 12 }], // South's actual 4, and the Q it should have played
    });
    const trickLog: Trick[] = [trick("W", [
      ["W", { suit: "H", rank: 2 }], ["N", { suit: "H", rank: 3 }], ["E", { suit: "H", rank: 11 }], ["S", { suit: "H", rank: 4 }],
    ], "E")];
    const play: TrickPlayAnalysis = {
      trickNumber: 1, seat: "S", handRole: "declarer", cardPlayed: { suit: "H", rank: 4 },
      actualTricksRemaining: 5, bestTricksRemaining: 6, wasOptimal: false, tricksLost: 1,
      betterCards: [{ suit: "H", rank: 12 }],
    };
    const text = explainMistake(deal, trickLog, play);
    expect(text).toContain("♥4");
    expect(text).toContain("East");
    expect(text).toContain("♥J");
    expect(text).toContain("♥Q");
    expect(text).toContain("would have won it instead");
    expect(text).not.toContain("cashed"); // no trick 2 in this fixture — nothing to report a run over
  });

  it("uses the softer same-suit framing when the trick was won by declarer's own side anyway", () => {
    // South's actual ace wins this trick outright, but ducking (a low
    // club) was still the double-dummy-correct play — the classic
    // hold-up: right about who wins *this* trick, wrong about the hand.
    const deal = buildDeal({
      W: [{ suit: "C", rank: 5 }],
      N: [{ suit: "C", rank: 7 }],
      E: [{ suit: "C", rank: 9 }],
      S: [{ suit: "C", rank: 14 }, { suit: "C", rank: 4 }],
    });
    const trickLog: Trick[] = [trick("W", [
      ["W", { suit: "C", rank: 5 }], ["N", { suit: "C", rank: 7 }], ["E", { suit: "C", rank: 9 }], ["S", { suit: "C", rank: 14 }],
    ], "S")];
    const play: TrickPlayAnalysis = {
      trickNumber: 1, seat: "S", handRole: "declarer", cardPlayed: { suit: "C", rank: 14 },
      actualTricksRemaining: 6, bestTricksRemaining: 7, wasOptimal: false, tricksLost: 1,
      betterCards: [{ suit: "C", rank: 4 }],
    };
    const text = explainMistake(deal, trickLog, play);
    expect(text).toContain("♣A");
    expect(text).toContain("♣4");
    expect(text).toContain("doesn't change who wins this exact trick");
    expect(text).toContain("1 trick");
  });

  it("explains a discard that opens up the defense's length in that suit", () => {
    // South is void in diamonds and must discard. Fully explicit hands
    // (not the generic filler) so the club-length comparison the
    // commentary makes is exactly controlled: South's side ends this
    // trick holding zero clubs against the defense's twelve.
    const deal: Deal = {
      hands: {
        N: hand("AKQJT3..T876543."),
        E: hand("4.JT9.QJ9.JT9876"),
        S: hand("98765.8765432..5"),
        W: hand("2.AKQ.AK2.AKQ432"),
      },
      contract: { level: 3, strain: "NT", declarer: "S" },
      dummy: "N",
      openingLeader: "W",
      decisionPoint: { type: "finesse", suit: "S" },
    };
    const trickLog: Trick[] = [trick("W", [
      ["W", { suit: "D", rank: 2 }], ["N", { suit: "D", rank: 3 }], ["E", { suit: "D", rank: 9 }], ["S", { suit: "C", rank: 5 }],
    ], "E")];
    const play: TrickPlayAnalysis = {
      trickNumber: 1, seat: "S", handRole: "declarer", cardPlayed: { suit: "C", rank: 5 },
      actualTricksRemaining: 5, bestTricksRemaining: 6, wasOptimal: false, tricksLost: 1,
      betterCards: [{ suit: "S", rank: 5 }],
    };
    const text = explainMistake(deal, trickLog, play);
    expect(text).toContain("Discarding ♣5");
    expect(text).toContain("against East/West's 12");
    expect(text).toContain("open for them to run");
    expect(text).toContain("♠5");
  });

  it("explains a lead of the wrong suit", () => {
    const deal = buildDeal({
      N: [{ suit: "C", rank: 5 }],
      E: [{ suit: "C", rank: 6 }],
      S: [{ suit: "S", rank: 3 }, { suit: "H", rank: 4 }],
      W: [{ suit: "S", rank: 2 }],
    });
    const trickLog: Trick[] = [trick("S", [
      ["S", { suit: "S", rank: 3 }], ["W", { suit: "S", rank: 2 }], ["N", { suit: "C", rank: 5 }], ["E", { suit: "C", rank: 6 }],
    ], "S")];
    const play: TrickPlayAnalysis = {
      trickNumber: 1, seat: "S", handRole: "declarer", cardPlayed: { suit: "S", rank: 3 },
      actualTricksRemaining: 6, bestTricksRemaining: 7, wasOptimal: false, tricksLost: 1,
      betterCards: [{ suit: "H", rank: 4 }],
    };
    const text = explainMistake(deal, trickLog, play);
    expect(text).toContain("Leading ♠3");
    expect(text).toContain("♥4");
    expect(text).toContain("from ♥");
  });
});
