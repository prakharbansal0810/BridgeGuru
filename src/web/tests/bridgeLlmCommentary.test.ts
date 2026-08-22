import { afterEach, describe, expect, it, vi } from "vitest";
import { enrichWithLlmCommentary } from "@/lib/server/bridge/llmCommentary";
import type { TrickPlayAnalysis } from "@/lib/server/bridge/analysis";
import type { Deal, Trick } from "@/lib/server/bridge/types";

const deal: Deal = {
  hands: { N: [], E: [], S: [], W: [] },
  contract: { level: 3, strain: "NT", declarer: "S" },
  dummy: "N",
  openingLeader: "W",
  decisionPoint: { type: "finesse", suit: "C" },
};
const tricks: Trick[] = [];

function mistake(trickNumber: number, seat: "N" | "S"): TrickPlayAnalysis {
  return {
    trickNumber, seat, handRole: seat === "N" ? "dummy" : "declarer",
    cardPlayed: { suit: "C", rank: 4 }, actualTricksRemaining: 5, bestTricksRemaining: 6,
    wasOptimal: false, tricksLost: 1, betterCards: [{ suit: "C", rank: 12 }],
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
