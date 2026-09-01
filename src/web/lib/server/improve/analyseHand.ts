import "server-only";
import { HttpError } from "../http";
import { analyseHandLimiter } from "../rateLimit";
import { importDeal, isImportError, type HandFields } from "../bridge/handImport";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete } from "../bridge/playEngine";
import { solveBoard } from "../bridge/doubleDummy";
import { analyzeDeal, type DealAnalysis } from "../bridge/analysis";
import { MISTAKE_THEMES } from "../bridge/mistakeThemes";
import type { Card, Deal, Seat, Trick } from "../bridge/types";

// Analyse any pasted hand — LIN, PBN or four typed hands — with the same
// trick-by-trick "vs. perfect play" breakdown and weakness tags the drills use.

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_TEXT: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const cardText = (c: Card): string => `${SUIT_GLYPH[c.suit]}${RANK_TEXT[c.rank] ?? c.rank}`;

export interface AnalysedPlay {
  trickNumber: number;
  seat: Seat;
  handRole: "dummy" | "declarer" | "defender";
  cardPlayed: string;
  wasOptimal: boolean;
  tricksLost: number;
  betterCards: string;
  commentary: string | null;
  themes: Array<{ slug: string; label: string }>;
}

export interface HandAnalysis {
  source: "lin" | "pbn" | "fields";
  contract: string;
  declarer: Seat;
  hands: Record<Seat, Card[]>;
  /** Double-dummy tricks the declaring side takes on best play by everyone. */
  parDeclarerTricks: number;
  parDefenderTricks: number;
  contractResult: string;
  graded: "declarer" | "defenders";
  playsAnalysed: number;
  totalTricksLost: number;
  plays: AnalysedPlay[];
  /** Aggregate: how many tricks each weakness cost across this deal. */
  weaknessTags: Array<{ slug: string; label: string; tricksBled: number; count: number }>;
  note: string | null;
  /** Present only when a full 13-trick play was pasted: the raw tricks and the
   *  card-object analysis, so the client can render the same trick-by-trick
   *  replay stepper the placement Decision Lab uses. */
  replay?: {
    tricks: Trick[];
    analysis: DealAnalysis;
  };
  /** Present with `replay` — the deal + full play order, so the client can carve
   *  a shareable one-decision puzzle out of the analysed deal. */
  puzzleSource?: {
    dealData: Deal;
    playLog: Array<{ seat: Seat; card: Card }>;
  };
}

function buildDeal(imported: ReturnType<typeof importDeal>): Deal {
  return {
    hands: imported.hands,
    contract: imported.contract,
    dummy: imported.dummy,
    openingLeader: imported.openingLeader,
    decisionPoint: { type: "finesse", suit: imported.contract.strain === "NT" ? "S" : imported.contract.strain },
  };
}

/** Replay the pasted cards, letting the engine assign each to whoever is on turn. */
function replay(deal: Deal, cards: Card[]) {
  const state = initPlayState(deal);
  for (const card of cards) {
    if (isHandComplete(state)) break;
    try {
      applyPlay(state, deal, state.turn, card);
    } catch (e) {
      if (e instanceof IllegalPlayError) {
        throw new HttpError(400, `The play stops making sense at ${cardText(card)} (${e.message}). Check the card order.`);
      }
      throw e;
    }
  }
  return state;
}

export async function analyseHand(input: {
  format: "lin" | "pbn" | "fields";
  text?: string;
  fields?: HandFields;
  grade?: "declarer" | "defenders";
  userId: string;
}): Promise<HandAnalysis> {
  const limit = analyseHandLimiter.check(input.userId);
  if (!limit.allowed) throw new HttpError(429, `Too many analyses. Try again in ${limit.retryAfterSeconds} seconds.`);

  let imported: ReturnType<typeof importDeal>;
  try {
    imported = importDeal({ format: input.format, text: input.text, fields: input.fields });
  } catch (e) {
    if (isImportError(e)) throw new HttpError(400, e.message);
    throw e;
  }

  const deal = buildDeal(imported);
  const nsDeclares = deal.contract.declarer === "N" || deal.contract.declarer === "S";
  const graded: "declarer" | "defenders" = input.grade ?? "declarer";
  const gradedSeats: Seat[] =
    graded === "declarer"
      ? (nsDeclares ? ["N", "S"] : ["E", "W"])
      : (nsDeclares ? ["E", "W"] : ["N", "S"]);

  // Par from the opening lead.
  const leadCands = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  const bestDefence = Math.max(...leadCands.map((c) => c.tricksRemaining));
  const parDeclarerTricks = 13 - bestDefence;
  const target = 6 + deal.contract.level;
  const diff = parDeclarerTricks - target;
  const contractResult =
    diff === 0 ? "makes exactly" : diff > 0 ? `makes +${diff}` : `off ${-diff}`;

  const state = replay(deal, imported.playedCards);
  const completeTricks = state.tricks.length;

  if (completeTricks === 0) {
    return {
      source: imported.source,
      contract: `${deal.contract.level}${deal.contract.strain === "NT" ? "NT" : SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`,
      declarer: deal.contract.declarer,
      hands: deal.hands,
      parDeclarerTricks,
      parDefenderTricks: bestDefence,
      contractResult: `double-dummy, ${deal.contract.level}${deal.contract.strain} ${contractResult}`,
      graded,
      playsAnalysed: 0,
      totalTricksLost: 0,
      plays: [],
      weaknessTags: [],
      note: "No card play was included — this is the double-dummy result only. Paste the play sequence to grade it trick by trick.",
    };
  }

  const analysis = await analyzeDeal(deal, state.tricks, { seats: gradedSeats });

  const plays: AnalysedPlay[] = analysis.plays.map((p) => ({
    trickNumber: p.trickNumber,
    seat: p.seat,
    handRole: p.handRole,
    cardPlayed: cardText(p.cardPlayed),
    wasOptimal: p.wasOptimal,
    tricksLost: p.tricksLost,
    betterCards: p.betterCards.map(cardText).join(" / "),
    commentary: p.commentary ?? null,
    themes: (p.themes ?? [])
      .filter((s) => MISTAKE_THEMES[s])
      .map((slug) => ({ slug, label: MISTAKE_THEMES[slug].label })),
  }));

  const tagAgg = new Map<string, { tricksBled: number; count: number }>();
  for (const p of analysis.plays) {
    for (const slug of p.themes ?? []) {
      if (!MISTAKE_THEMES[slug]) continue;
      const e = tagAgg.get(slug) ?? { tricksBled: 0, count: 0 };
      e.tricksBled += p.tricksLost;
      e.count += 1;
      tagAgg.set(slug, e);
    }
  }
  const weaknessTags = [...tagAgg.entries()]
    .map(([slug, e]) => ({ slug, label: MISTAKE_THEMES[slug].label, ...e }))
    .sort((a, b) => b.tricksBled - a.tricksBled);

  return {
    source: imported.source,
    contract: `${deal.contract.level}${deal.contract.strain === "NT" ? "NT" : SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`,
    declarer: deal.contract.declarer,
    hands: deal.hands,
    parDeclarerTricks,
    parDefenderTricks: bestDefence,
    contractResult: completeTricks === 13
      ? `${deal.contract.declarer === "N" || deal.contract.declarer === "S"
          ? state.tricks.filter((t) => t.winner === "N" || t.winner === "S").length
          : state.tricks.filter((t) => t.winner === "E" || t.winner === "W").length} tricks as played · double-dummy ${contractResult}`
      : `${completeTricks} tricks played so far · double-dummy ${deal.contract.level}${deal.contract.strain} ${contractResult}`,
    graded,
    playsAnalysed: analysis.plays.length,
    totalTricksLost: analysis.totalTricksLost,
    plays,
    weaknessTags,
    note: completeTricks < 13 ? "The paste ended before the last trick — everything up to there is graded." : null,
    replay: completeTricks === 13 ? { tricks: state.tricks, analysis } : undefined,
    puzzleSource: completeTricks === 13
      ? { dealData: deal, playLog: state.tricks.flatMap((t) => t.cards) }
      : undefined,
  };
}
