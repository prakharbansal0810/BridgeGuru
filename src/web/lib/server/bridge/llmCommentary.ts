import "server-only";
// Optional LLM enrichment for the rule-based commentary commentary.ts
// already computes for every suboptimal play. commentary.ts's rule-based
// prose is grounded and always available (it's the required baseline —
// see analysis.ts), but it's necessarily limited to a few well-understood
// patterns; real bridge reasoning is far more contextual than that.
// Confirmed with the user: fall back to the AI model for richer, more specific
// pedagogical explanations, same "optional credential, real behaviour
// when set, graceful no-op otherwise" shape this app already uses for
// Razorpay/SendGrid/Twilio/JaaS (see e.g. lib/server/payments/razorpay.ts,
// which this file's plain-fetch style mirrors — no SDK dependency needed
// for a REST API this simple).
import { logger } from "../logger";
import type { Card, Deal, Trick } from "./types";
import type { TrickPlayAnalysis } from "./analysis";

const API_URL = "https://api.anthropic.com/v1/messages";
const MODEL = "claude-sonnet-5";
const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK_NAME: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "T" };
const cardName = (c: Card) => `${SUIT_SYMBOL[c.suit]}${RANK_NAME[c.rank] ?? c.rank}`;
const handPbn = (cards: Card[]) =>
  (["S", "H", "D", "C"] as const)
    .map((suit) => cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank).map((c) => RANK_NAME[c.rank] ?? String(c.rank)).join(""))
    .join(".");

function buildPrompt(deal: Deal, tricks: Trick[], mistakes: TrickPlayAnalysis[]): string {
  const hands = (["N", "E", "S", "W"] as const).map((seat) => `${seat}: ${handPbn(deal.hands[seat])}`).join("\n");
  const play = tricks
    .map((trick, i) => `Trick ${i + 1} (led by ${trick.leader}): ${trick.cards.map((c) => `${c.seat}=${cardName(c.card)}`).join(" ")} — won by ${trick.winner}`)
    .join("\n");
  const asks = mistakes
    .map((m) => `- trickNumber ${m.trickNumber}, seat ${m.seat} (${m.handRole}): played ${cardName(m.cardPlayed)}, double-dummy best was ${m.betterCards.map(cardName).join(" or ")} (${m.tricksLost} trick${m.tricksLost === 1 ? "" : "s"} lost)`)
    .join("\n");

  return `You are a bridge teacher reviewing a completed deal with a learner. The contract is ${deal.contract.level}${deal.contract.strain} by ${deal.contract.declarer} (dummy is ${deal.dummy}).

All four original hands (PBN, spades.hearts.diamonds.clubs, high to low):
${hands}

The complete play, trick by trick:
${play}

The learner (North=dummy, South=declarer) made these double-dummy-suboptimal plays:
${asks}

For each one, write a short, specific paragraph (2-4 sentences) explaining exactly why the actual card was wrong and what real bridge problem it caused or failed to solve — referencing the actual cards, suits, and entries in THIS deal, not generic principles. A learner reading it should understand precisely what they missed. Do not just restate the trick count already given above.

Respond with ONLY a JSON array, no other text, in this exact shape:
[{"trickNumber": <number>, "seat": "<N or S>", "commentary": "<your paragraph>"}, ...]
One entry for every suboptimal play listed above, in any order.`;
}

function parseResponse(text: string): { trickNumber: number; seat: string; commentary: string }[] | null {
  const start = text.indexOf("[");
  const end = text.lastIndexOf("]");
  if (start === -1 || end === -1 || end < start) return null;
  try {
    const parsed = JSON.parse(text.slice(start, end + 1));
    if (!Array.isArray(parsed)) return null;
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Overwrites `commentary` on each suboptimal play in `plays` with a
 * richer, LLM-written explanation, IN PLACE — leaves the rule-based
 * commentary.ts prose untouched on every play this doesn't successfully
 * cover (no key set, API error, malformed response, a play the model's
 * response didn't include). Never throws: any failure here should
 * degrade to the existing rule-based commentary, not break the analysis.
 */
export async function enrichWithLlmCommentary(deal: Deal, tricks: Trick[], plays: TrickPlayAnalysis[]): Promise<void> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return;
  const mistakes = plays.filter((p) => !p.wasOptimal);
  if (!mistakes.length) return;

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({
        model: MODEL,
        max_tokens: 4096,
        messages: [{ role: "user", content: buildPrompt(deal, tricks, mistakes) }],
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "LLM commentary request failed — keeping rule-based commentary");
      return;
    }
    const body = await res.json();
    const text = body?.content?.[0]?.text;
    if (typeof text !== "string") {
      logger.warn("LLM commentary response had no text content — keeping rule-based commentary");
      return;
    }
    const parsed = parseResponse(text);
    if (!parsed) {
      logger.warn("LLM commentary response was not valid JSON — keeping rule-based commentary");
      return;
    }
    const bySeat = new Map(mistakes.map((m) => [`${m.trickNumber}:${m.seat}`, m]));
    for (const entry of parsed) {
      if (typeof entry?.commentary !== "string" || !entry.commentary.trim()) continue;
      const target = bySeat.get(`${entry.trickNumber}:${entry.seat}`);
      if (target) target.commentary = entry.commentary.trim();
    }
  } catch (err) {
    logger.warn({ err }, "LLM commentary request errored — keeping rule-based commentary");
  }
}

// Exported only for tests — not part of the public surface callers use.
export const __test__ = { buildPrompt, parseResponse };
