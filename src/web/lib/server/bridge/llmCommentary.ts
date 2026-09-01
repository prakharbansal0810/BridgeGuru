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
import { applyPlay, initPlayState, type PlayState } from "./playEngine";
import type { Card, Deal, Rank, Seat, Suit, Trick } from "./types";
import { SEATS } from "./types";
import type { TrickPlayAnalysis } from "./analysis";

const API_URL = "https://api.anthropic.com/v1/messages";
// Haiku, not Sonnet: this task is turning already-computed structured
// facts into a few short paragraphs, not open-ended reasoning — it
// doesn't need the frontier tier. Confirmed live: Sonnet 5 spent its
// entire token budget on an internal "thinking" block before ever
// emitting the answer (stop_reason "max_tokens", zero usable text) even
// at max_tokens 16000, making a single deal's analysis take 50s+; Haiku
// is the latency/cost-optimized tier and doesn't exhibit the same
// runaway-thinking behaviour for a task this constrained.
const MODEL = "claude-haiku-4-5-20251001";
const SUIT_SYMBOL = { S: "♠", H: "♥", D: "♦", C: "♣" } as const;
const RANK_NAME: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_FULL: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const HIGH_RANKS: Rank[] = [14, 13, 12, 11];
const cardName = (c: Card) => `${SUIT_SYMBOL[c.suit]}${RANK_NAME[c.rank] ?? c.rank}`;
const roleOf = (seat: Seat, deal: Deal): "declarer" | "dummy" | "defender" =>
  seat === deal.contract.declarer ? "declarer" : seat === deal.dummy ? "dummy" : "defender";
/** The hands the player in `seat` can legitimately see: dummy always, plus their
 *  own hand — and, for declarer, dummy + declarer (they run both). */
const visibleFrom = (seat: Seat, deal: Deal): Seat[] =>
  roleOf(seat, deal) === "defender" ? [deal.dummy, seat] : [deal.dummy, deal.contract.declarer];
const handPbn = (cards: Card[]) =>
  (["S", "H", "D", "C"] as const)
    .map((suit) => cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank).map((c) => RANK_NAME[c.rank] ?? String(c.rank)).join(""))
    .join(".");

/** Replays `deal` through `tricks` up to (not including) the specific card at (trickNumber, seat) — the exact position the player was actually deciding from, so suitContext below reflects only what was genuinely knowable at that point, not the double-dummy-complete deal. */
function stateBeforePlay(deal: Deal, tricks: Trick[], trickNumber: number, seat: Seat, card: Card): PlayState {
  const state = initPlayState(deal);
  for (let i = 0; i < trickNumber - 1; i++) {
    for (const play of tricks[i].cards) applyPlay(state, deal, play.seat, play.card);
  }
  const trick = tricks[trickNumber - 1];
  for (const play of trick.cards) {
    if (play.seat === seat && play.card.suit === card.suit && play.card.rank === card.rank) break;
    applyPlay(state, deal, play.seat, play.card);
  }
  return state;
}

/**
 * What the player in the deciding seat could actually know about one suit
 * at this exact moment — the holdings they can genuinely see (`visible`:
 * dummy always, plus their own hand, plus declarer's if they are declarer),
 * how many cards of the suit have already been played (and by whom, so a
 * discard/void already shown is usable information), and how many — plus
 * which specific honours — are still unaccounted for and therefore
 * somewhere in the two concealed hands. This is the actual "count the
 * suit" reasoning a real player uses; the model gets it as data instead of
 * reconstructing it from a bare play log.
 */
function suitContext(state: PlayState, tricks: Trick[], uptoTrickIndex: number, suit: Suit, visible: readonly Seat[], deal: Deal): string {
  const inSuit = (seat: Seat) => state.remainingHands[seat].filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
  const visibleSet = new Set(visible);
  const hidden = SEATS.filter((s) => !visibleSet.has(s));

  // "Already played" needs every hand (a played card is simply the one
  // rank no longer resting in ANY of the four) — but "still out" must NOT
  // count a rank a concealed hand currently holds as already accounted
  // for; the point is naming the honours the player can't see yet.
  const heldAnywhere = new Set(SEATS.flatMap((s) => state.remainingHands[s]).filter((c) => c.suit === suit).map((c) => c.rank));
  const playedBy: string[] = [];
  for (let i = 0; i <= uptoTrickIndex && i < tricks.length; i++) {
    for (const play of tricks[i].cards) {
      if (play.card.suit === suit && !heldAnywhere.has(play.card.rank)) playedBy.push(`${cardName(play.card)} by ${play.seat}`);
    }
  }

  const seen = visible.map((seat) => {
    const label = roleOf(seat, deal) === "defender" ? `${SEAT_FULL[seat]} (you)` : roleOf(seat, deal);
    return `${label} holds ${inSuit(seat).map(cardName).join("") || "none"}`;
  });
  const hiddenCards = hidden.flatMap(inSuit);
  const hiddenRanks = new Set(hiddenCards.map((c) => c.rank));
  const stillOut = HIGH_RANKS.filter((r) => hiddenRanks.has(r)).map((r) => RANK_NAME[r]);
  return `${SUIT_SYMBOL[suit]}: ${seen.join(", ")}; already played: ${playedBy.join(", ") || "none yet"}; ${hiddenCards.length} card${hiddenCards.length === 1 ? "" : "s"} still unseen between the two concealed hands${stillOut.length ? `, including ${stillOut.join("/")} — work out who's more likely to hold them from what's already been shown` : ""}.`;
}

function buildPrompt(deal: Deal, tricks: Trick[], mistakes: TrickPlayAnalysis[]): string {
  const hands = (["N", "E", "S", "W"] as const).map((seat) => `${seat}: ${handPbn(deal.hands[seat])}`).join("\n");
  const play = tricks
    .map((trick, i) => `Trick ${i + 1} (led by ${trick.leader}): ${trick.cards.map((c) => `${c.seat}=${cardName(c.card)}`).join(" ")} — won by ${trick.winner}`)
    .join("\n");
  const asks = mistakes
    .map((m) => {
      const state = stateBeforePlay(deal, tricks, m.trickNumber, m.seat, m.cardPlayed);
      const suits = new Set([m.cardPlayed.suit, ...m.betterCards.map((c) => c.suit)]);
      const context = [...suits].map((s) => suitContext(state, tricks, m.trickNumber - 1, s, visibleFrom(m.seat, deal), deal)).join("\n    ");
      return `- trickNumber ${m.trickNumber}, seat ${m.seat} — ${SEAT_FULL[m.seat]} (${m.handRole}): played ${cardName(m.cardPlayed)}, double-dummy best was ${m.betterCards.map(cardName).join(" or ")} (${m.tricksLost} trick${m.tricksLost === 1 ? "" : "s"} lost)\n    What was actually knowable at that moment:\n    ${context}`;
    })
    .join("\n");

  const seatRoles = [...new Set(mistakes.map((m) => `${SEAT_FULL[m.seat]} (${m.handRole})`))].join(" and ");

  return `You are a bridge teacher reviewing a completed deal with a learner. The contract is ${deal.contract.level}${deal.contract.strain} by ${SEAT_FULL[deal.contract.declarer]} (dummy is ${SEAT_FULL[deal.dummy]}).

All four original hands (PBN, spades.hearts.diamonds.clubs, high to low) — for your own reference only:
${hands}

The complete play, trick by trick:
${play}

The learner was ${seatRoles} and made these double-dummy-suboptimal plays. For each, "what was actually knowable at that moment" gives you the real state of information a player in that seat had right then — the hands they could genuinely see (dummy is visible to everyone; a defender also sees only their own hand; declarer runs both dummy and their own hand), what's already been played and by whom, and how many/which honours of the suit are still unaccounted for:
${asks}

For each mistake, write a short, specific paragraph (2-4 sentences) explaining why the actual card was wrong — reason the way a player in that seat actually would, from what was knowable at that point (the suit-count and honour-location facts given above), not from omniscient double-dummy knowledge of exactly where every card sits. Name the specific missing honours and say concretely who was more likely to hold them and why (e.g. an opponent already shown out of another suit, or a count that only works out one way), and say what the wrong card actually cost. Reference the real cards/suits/entries in THIS deal throughout — never a generic principle on its own, and never just restate the trick count already given above.

Respond with ONLY a JSON array, no other text, in this exact shape:
[{"trickNumber": <number>, "seat": "<the seat letter: N, E, S or W>", "commentary": "<your paragraph>"}, ...]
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
        // Generous relative to the actual output (a JSON array of short
        // paragraphs, well under 2000 tokens even for a deal with every
        // trick suboptimal) — see the MODEL comment above for why this
        // still matters even on the faster tier.
        max_tokens: 8000,
        messages: [{ role: "user", content: buildPrompt(deal, tricks, mistakes) }],
      }),
    });
    if (!res.ok) {
      logger.warn({ status: res.status }, "LLM commentary request failed — keeping rule-based commentary");
      return;
    }
    const body = await res.json();
    // Don't assume content[0] is the text block — a "thinking" block (or
    // any other content type) can legitimately come first; find the
    // first block that actually has text instead of indexing blindly.
    const blocks: { type?: string; text?: string }[] = Array.isArray(body?.content) ? body.content : [];
    const text = blocks.find((b) => typeof b?.text === "string")?.text;
    if (typeof text !== "string") {
      logger.warn({ blockTypes: blocks.map((b) => b?.type), stopReason: body?.stop_reason }, "LLM commentary response had no text content — keeping rule-based commentary");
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
export const __test__ = { buildPrompt, parseResponse, suitContext, stateBeforePlay };
