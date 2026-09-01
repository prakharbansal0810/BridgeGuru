import { afterEach, describe, expect, it, vi } from "vitest";
import { __test__, enrichWithLlmCommentary } from "@/lib/server/bridge/llmCommentary";
import type { TrickPlayAnalysis } from "@/lib/server/bridge/analysis";
import { makeDeck, SEATS, cardKey, type Card, type Deal, type Seat, type Trick } from "@/lib/server/bridge/types";

/** Full, valid 52-card deal: `required[seat]` cards placed exactly as given, everything else filled in from the rest of the deck (same helper shape as tests/bridgeCommentary.test.ts's). */
function buildDeal(required: Partial<Record<Seat, Card[]>>): Deal {
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  const used = new Set<string>();
  for (const seat of SEATS) for (const c of required[seat] ?? []) { hands[seat].push(c); used.add(cardKey(c)); }
  const pool = makeDeck().filter((c) => !used.has(cardKey(c)));
  for (const seat of SEATS) while (hands[seat].length < 13) hands[seat].push(pool.pop()!);
  return { hands, contract: { level: 3, strain: "NT", declarer: "S" }, dummy: "N", openingLeader: "W", decisionPoint: { type: "finesse", suit: "C" } };
}

function trick(leader: Seat, cards: [Seat, Card][], winner: Seat): Trick {
  return { leader, cards: cards.map(([seat, card]) => ({ seat, card })), winner };
}

// Three real, engine-valid tricks (turn order and NT trick-winner both
// consistent with playEngine's own rules — enrichWithLlmCommentary now
// replays the actual play log to compute suit-count context, so a fake
// empty tricks array no longer works, unlike before this enrichment
// existed): trick 1 (W leads spades, South's ace wins), trick 2 (South
// leads hearts, North's king wins), trick 3 (North leads diamonds).
const tricks: Trick[] = [
  trick("W", [["W", { suit: "S", rank: 2 }], ["N", { suit: "S", rank: 5 }], ["E", { suit: "S", rank: 3 }], ["S", { suit: "S", rank: 14 }]], "S"),
  trick("S", [["S", { suit: "H", rank: 2 }], ["W", { suit: "H", rank: 3 }], ["N", { suit: "H", rank: 13 }], ["E", { suit: "H", rank: 4 }]], "N"),
  trick("N", [["N", { suit: "D", rank: 4 }], ["E", { suit: "D", rank: 5 }], ["S", { suit: "D", rank: 13 }], ["W", { suit: "D", rank: 2 }]], "S"),
];
const deal = buildDeal({
  W: [{ suit: "S", rank: 2 }, { suit: "H", rank: 3 }, { suit: "D", rank: 2 }],
  N: [{ suit: "S", rank: 5 }, { suit: "H", rank: 13 }, { suit: "D", rank: 4 }],
  E: [{ suit: "S", rank: 3 }, { suit: "H", rank: 4 }, { suit: "D", rank: 5 }],
  S: [{ suit: "S", rank: 14 }, { suit: "H", rank: 2 }, { suit: "D", rank: 13 }],
});

/** A suboptimal play matching the real card that seat actually played in `tricks[trickNumber-1]` (required, now that enrichWithLlmCommentary replays the log — see the `tricks` comment above). */
function mistake(trickNumber: 1 | 3, seat: "N" | "S"): TrickPlayAnalysis {
  const played = tricks[trickNumber - 1].cards.find((c) => c.seat === seat)!.card;
  return {
    trickNumber, seat, handRole: seat === "N" ? "dummy" : "declarer",
    cardPlayed: played, actualTricksRemaining: 5, bestTricksRemaining: 6,
    wasOptimal: false, tricksLost: 1, betterCards: [{ suit: played.suit, rank: 6 }],
    commentary: "rule-based fallback text",
  };
}

function stubAnthropicResponse(text: string, status = 200) {
  vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ content: [{ text }] }), { status })));
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.ANTHROPIC_API_KEY;
});

describe("suitContext", () => {
  const state = {
    remainingHands: {
      N: [{ suit: "S", rank: 5 }],
      S: [{ suit: "S", rank: 4 }],
      E: [{ suit: "S", rank: 11 }],
      W: [{ suit: "S", rank: 12 }],
    },
  } as Parameters<typeof __test__.suitContext>[0];
  const ctxTricks = [
    { leader: "W", cards: [{ seat: "W", card: { suit: "S", rank: 2 } }, { seat: "E", card: { suit: "S", rank: 3 } }], winner: "W" },
  ] as Parameters<typeof __test__.suitContext>[1];
  const dealLike = { contract: { declarer: "S" }, dummy: "N" } as Parameters<typeof __test__.suitContext>[5];

  it("from the declarer's seat: dummy + declarer visible, the defenders concealed", () => {
    // Dummy (N) holds the 5, declarer (S) the 4; the 2 and 3 have gone
    // (by West and East); East has the jack and West the queen right now —
    // "still out" names exactly those two, never a card just because it's
    // sitting in a concealed hand this test happens to know about.
    const text = __test__.suitContext(state, ctxTricks, 0, "S", ["N", "S"], dealLike);
    expect(text).toContain("dummy holds ♠5");
    expect(text).toContain("declarer holds ♠4");
    expect(text).toContain("♠2 by W");
    expect(text).toContain("♠3 by E");
    expect(text).toContain("2 cards still unseen"); // East's J + West's Q
    expect(text).toContain("including Q/J");
  });

  it("from a defender's seat: only dummy and that defender's own hand are visible", () => {
    // West is defending: sees dummy (N) and their own hand; declarer (S)
    // and partner (E) are the two concealed hands, holding the ♠4 and ♠J.
    const text = __test__.suitContext(state, ctxTricks, 0, "S", ["N", "W"], dealLike);
    expect(text).toContain("dummy holds ♠5");
    expect(text).toContain("West (you) holds ♠Q");
    expect(text).not.toContain("declarer holds");
    expect(text).toContain("2 cards still unseen"); // declarer's 4 + East's J
    expect(text).toContain("including J"); // the ♠4 is a spot, only the jack is a "still out" honour
  });
});

describe("enrichWithLlmCommentary", () => {
  it("never calls fetch when ANTHROPIC_API_KEY is unset", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(plays[0].commentary).toBe("rule-based fallback text");
  });

  it("never calls fetch when there are no mistakes to explain", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const optimal: TrickPlayAnalysis = { ...mistake(1, "S"), wasOptimal: true, tricksLost: 0, commentary: undefined };
    await enrichWithLlmCommentary(deal, tricks, [optimal]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("maps a well-formed response back onto the matching (trickNumber, seat) plays", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    stubAnthropicResponse(JSON.stringify([
      { trickNumber: 1, seat: "S", commentary: "rich LLM explanation for South" },
      { trickNumber: 3, seat: "N", commentary: "rich LLM explanation for North" },
    ]));
    const plays = [mistake(1, "S"), mistake(3, "N")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("rich LLM explanation for South");
    expect(plays[1].commentary).toBe("rich LLM explanation for North");
  });

  it("finds the text block even when it isn't content[0] (e.g. a thinking block came first)", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({
      content: [
        { type: "thinking", thinking: "reasoning about the deal..." },
        { type: "text", text: JSON.stringify([{ trickNumber: 1, seat: "S", commentary: "found past the thinking block" }]) },
      ],
    })));
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("found past the thinking block");
  });

  it("tolerates prose wrapped around the JSON array", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    stubAnthropicResponse(`Here is the analysis:\n[{"trickNumber": 1, "seat": "S", "commentary": "wrapped response"}]\nHope that helps!`);
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("wrapped response");
  });

  it("leaves rule-based commentary untouched on a non-200 response", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    stubAnthropicResponse("", 503);
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("rule-based fallback text");
  });

  it("leaves rule-based commentary untouched on malformed JSON", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    stubAnthropicResponse("not json at all");
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("rule-based fallback text");
  });

  it("leaves rule-based commentary untouched when fetch throws", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("network down"); }));
    const plays = [mistake(1, "S")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("rule-based fallback text");
  });

  it("leaves a play's commentary untouched if the response omits it", async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    stubAnthropicResponse(JSON.stringify([{ trickNumber: 1, seat: "S", commentary: "only this one" }]));
    const plays = [mistake(1, "S"), mistake(3, "N")];
    await enrichWithLlmCommentary(deal, tricks, plays);
    expect(plays[0].commentary).toBe("only this one");
    expect(plays[1].commentary).toBe("rule-based fallback text");
  });
});
