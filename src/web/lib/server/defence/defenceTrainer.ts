import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { defenceTrainerLimiter } from "../rateLimit";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { chooseDefensivePlay } from "../bridge/defenseBot";
import { solveBoard } from "../bridge/doubleDummy";
import { analyzeDeal, type DealAnalysis, type TrickPlayAnalysis } from "../bridge/analysis";
import { cardKey, type Card, type Deal, type Seat, type TrickCard } from "../bridge/types";
import { DEFENCE_DEALS, DEFENCE_RUNGS, defenceDealByVersion, buildDefenceDeal } from "../content/defenceDeals";
import { skeletonsForTheme, decisionPhrase, generateRatedDeal, type Skeleton } from "../bridge/dealGen";
import {
  applySoloCard,
  openingSoloState,
  parTricksFor,
  SoloPlayError,
  validateSoloLog,
  type SoloDeclarerState,
} from "../bridge/soloDeclarerPlay";
import type { Card as BridgeCard } from "../bridge/types";

// A generated deal's dealVersionId is "gen:<skeletonVersionId>:<seed>"; there
// is no authored spec, so the deal + its rating ride on the attempt row.
const GEN_PREFIX = "gen:";
const isGeneratedVersion = (v: string): boolean => v.startsWith(GEN_PREFIX);

interface GeneratedDefenceMeta {
  skeletonVersionId: string;
  seed: number;
  themeSlug: string;
  title: string;
  brief: string;
  auctionNote: string;
  keyIdea: string;
  parDefenderTricks: number;
  difficulty: { score: number; band: string; factors: string[] };
}

/** The authored-or-generated view a defence attempt needs: the deal + its labels. */
interface ResolvedDefenceDeal {
  deal: Deal;
  theme: string;
  title: string;
  brief: string;
  auctionNote: string;
  keyIdea: string;
  parDefenderTricks: number;
}
function resolveDefenceDeal(row: { dealVersionId: string; dealData: unknown; generatedMeta: unknown }): ResolvedDefenceDeal {
  if (isGeneratedVersion(row.dealVersionId)) {
    if (!row.dealData || !row.generatedMeta) throw new Error(`Generated defence attempt ${row.dealVersionId} is missing its deal`);
    const meta = row.generatedMeta as GeneratedDefenceMeta;
    return {
      deal: row.dealData as Deal,
      theme: meta.themeSlug,
      title: meta.title,
      brief: meta.brief,
      auctionNote: meta.auctionNote,
      keyIdea: meta.keyIdea,
      parDefenderTricks: meta.parDefenderTricks,
    };
  }
  const authored = defenceDealByVersion(row.dealVersionId);
  if (!authored) throw new Error(`Defence attempt points at unknown deal ${row.dealVersionId}`);
  return {
    deal: buildDefenceDeal(row.dealVersionId),
    theme: authored.theme,
    title: authored.title,
    brief: authored.brief,
    auctionNote: authored.auctionNote,
    keyIdea: authored.keyIdea,
    parDefenderTricks: authored.parDefenderTricks,
  };
}

// The solo defence trainer. The learner sits West and defends; East is the
// signalling defence bot (defenseBot.ts); North (dummy) and South
// (declarer) are played double-dummy so the learner's defence is measured
// against best declarer play. Stateful — one row per attempt — so each
// bot card is solved exactly once instead of being re-solved on every
// re-post. On completion the two defenders' seats are scored against the
// double-dummy optimum (analysis.ts).

const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const cardLabel = (c: Card): string => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;
const strainLabel = (deal: Deal): string =>
  `${deal.contract.level}${deal.contract.strain} by ${SEAT_NAME[deal.contract.declarer]}`;

export interface SignalCheckpoint {
  prompt: string;
  options: string[];
  correctIndex: number;
  explanation: string;
}

/**
 * If East's spot card carries an attitude signal — a discard, or a low/high
 * card played under partner's own lead — turn it into a self-check the
 * learner answers before playing on. Count and suit-preference signals are
 * left for a later rung. The answer travels with the prompt: this is a
 * learning nudge, not a scored assessment, and the learner sees the card
 * anyway.
 */
function signalCheckpoint(handBefore: Card[], currentTrick: PlayState["currentTrick"], card: Card): SignalCheckpoint | null {
  if (card.rank > 9) return null; // an honour is not a spot-card signal
  const ledSuit = currentTrick[0]?.card.suit ?? null;
  const leaderIsWest = currentTrick[0]?.seat === "W";
  const held = handBefore.filter((c) => c.suit === card.suit).length;
  const isDiscard = ledSuit !== null && !handBefore.some((c) => c.suit === ledSuit);
  const isFollowToPartner = leaderIsWest && ledSuit === card.suit;
  if (!isDiscard && !isFollowToPartner) return null;

  const where = isDiscard ? `discarding on ${SUIT_SYMBOL[ledSuit as string]}` : `following your ${SUIT_SYMBOL[card.suit]}`;
  if (held <= 1) {
    return {
      prompt: `Partner played the ${cardLabel(card)}, ${where}. What does it tell you?`,
      options: ["Encouraging — they want this suit", "Discouraging — nothing here", "Nothing — it was a forced card"],
      correctIndex: 2,
      explanation: "Partner had no choice, so that card carries no message.",
    };
  }
  const encouraging = card.rank >= 7;
  return {
    prompt: `Partner played the ${cardLabel(card)}, ${where}. What does it tell you?`,
    options: ["Encouraging — they want this suit", "Discouraging — look for tricks elsewhere", "Nothing — it was a forced card"],
    correctIndex: encouraging ? 0 : 1,
    explanation: encouraging
      ? `A high spot card is encouraging — partner likes ${SUIT_SYMBOL[card.suit]} and wants you to keep going.`
      : `A low spot card is discouraging — partner has little in ${SUIT_SYMBOL[card.suit]}; switch your attack.`,
  };
}

function restoreState(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const play of playLog) applyPlay(state, deal, play.seat, play.card);
  return state;
}
function flatten(state: PlayState): TrickCard[] {
  return [...state.tricks.flatMap((trick) => trick.cards), ...state.currentTrick];
}

/** The double-dummy best card for whoever is on play (used for North/South). */
async function bestCardFor(deal: Deal, state: PlayState): Promise<Card> {
  const leader = state.currentTrick.length ? state.currentTrick[0].seat : state.turn;
  const candidates = await solveBoard(state.remainingHands, deal.contract.strain, leader, state.currentTrick);
  const best = Math.max(...candidates.map((c) => c.tricksRemaining));
  return (candidates.find((c) => c.tricksRemaining === best) ?? candidates[0]).card;
}

interface DriveResult {
  partnerSignal: { card: Card; note: string; checkpoint: SignalCheckpoint | null } | null;
}

/** Advance every non-West turn until it is West's turn again or the hand ends. */
async function drive(deal: Deal, state: PlayState): Promise<DriveResult> {
  let partnerSignal: DriveResult["partnerSignal"] = null;
  while (!isHandComplete(state) && state.turn !== "W") {
    if (state.turn === "E") {
      const handBefore = [...state.remainingHands.E];
      const play = chooseDefensivePlay("E", deal, state);
      partnerSignal = { card: play.card, note: play.rationale, checkpoint: signalCheckpoint(handBefore, state.currentTrick, play.card) };
      applyPlay(state, deal, "E", play.card);
    } else {
      applyPlay(state, deal, state.turn, await bestCardFor(deal, state));
    }
  }
  return { partnerSignal };
}

export async function listDefenceDeals(userId: string) {
  const attempts = await prisma.defenceAttempt.findMany({
    where: { learnerId: userId },
    select: { id: true, dealVersionId: true, status: true, defenderTricks: true, result: true, generatedMeta: true, completedAt: true, createdAt: true },
  });
  const bestByDeal = new Map<string, { bestTricks: number; par: boolean }>();
  const inProgressByDeal = new Map<string, string>();
  for (const a of attempts) {
    if (a.status === "in_progress") { inProgressByDeal.set(a.dealVersionId, a.id); continue; }
    const prev = bestByDeal.get(a.dealVersionId);
    const tricks = a.defenderTricks ?? 0;
    if (!prev || tricks > prev.bestTricks) bestByDeal.set(a.dealVersionId, { bestTricks: tricks, par: a.result === "par" || (prev?.par ?? false) });
    else if (a.result === "par") bestByDeal.set(a.dealVersionId, { ...prev, par: true });
  }

  const ordered = [...DEFENCE_DEALS].sort((a, b) => a.rung - b.rung);

  // Generated defence drills the learner has started — newest attempt per deal.
  const genByDeal = new Map<string, typeof attempts[number]>();
  for (const a of attempts) {
    if (!isGeneratedVersion(a.dealVersionId)) continue;
    const prev = genByDeal.get(a.dealVersionId);
    if (!prev || (a.createdAt > prev.createdAt)) genByDeal.set(a.dealVersionId, a);
  }
  const generated = [...genByDeal.values()]
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
    .map((a) => {
      const meta = a.generatedMeta as GeneratedDefenceMeta | null;
      const best = bestByDeal.get(a.dealVersionId);
      return {
        versionId: a.dealVersionId,
        themeSlug: meta?.themeSlug ?? "",
        title: meta?.title ?? "Generated defence deal",
        difficulty: meta?.difficulty ?? null,
        parDefenderTricks: meta?.parDefenderTricks ?? null,
        status: a.status,
        bestDefenderTricks: best?.bestTricks ?? null,
        reachedPar: best?.par ?? false,
        resumeAttemptId: inProgressByDeal.get(a.dealVersionId) ?? null,
        lastAttemptId: a.id,
      };
    });

  const deals = ordered.map((deal) => {
    const best = bestByDeal.get(deal.versionId);
    return {
      versionId: deal.versionId,
      rung: deal.rung,
      skill: deal.skill,
      theme: deal.theme,
      title: deal.title,
      brief: deal.brief,
      auctionNote: deal.auctionNote,
      parDefenderTricks: deal.parDefenderTricks,
      bothSides: deal.bothSides ? true : false,
      attempted: best !== undefined,
      bestDefenderTricks: best?.bestTricks ?? null,
      reachedPar: best?.par ?? false,
      resumeAttemptId: inProgressByDeal.get(deal.versionId) ?? null,
    };
  });

  // The nine-rung ladder. A rung with no authored deals yet is shown as
  // "coming" so the curriculum shape is visible before it's filled in. A
  // rung is "mastered" once the learner has reached par on every deal in it.
  const rungs = DEFENCE_RUNGS.map((r) => {
    const rungDeals = deals.filter((d) => d.rung === r.rung);
    const attempted = rungDeals.filter((d) => d.attempted).length;
    const atPar = rungDeals.filter((d) => d.reachedPar).length;
    return {
      rung: r.rung,
      skill: r.skill,
      blurb: r.blurb,
      dealCount: rungDeals.length,
      attempted,
      atPar,
      mastered: rungDeals.length > 0 && atPar === rungDeals.length,
      comingSoon: rungDeals.length === 0,
      versionIds: rungDeals.map((d) => d.versionId),
    };
  });

  return { deals, rungs, generated };
}

// ---- Both-Sides: replay a defended deal from declarer's chair --------------
// Stateless, like the guest daily deal: the client holds the play log, the
// server replays + validates + drives East/West. Only offered for deals the
// author flagged `bothSides`.

export interface BothSidesState extends SoloDeclarerState {
  dealVersionId: string;
  title: string;
  keyIdea: string;
}

function bothSidesDeal(dealVersionId: string) {
  const authored = defenceDealByVersion(dealVersionId);
  if (!authored) throw new HttpError(404, "Defence deal not found");
  if (!authored.bothSides) throw new HttpError(400, "This deal has no declarer-side version");
  return authored;
}

export async function startBothSides(userId: string, dealVersionId: string): Promise<BothSidesState> {
  const limit = defenceTrainerLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many attempts. Try again in ${limit.retryAfterSeconds} seconds.`);
  const authored = bothSidesDeal(dealVersionId);
  const deal = buildDefenceDeal(dealVersionId);
  const par = await parTricksFor(deal);
  return { ...openingSoloState(deal, par), dealVersionId, title: authored.title, keyIdea: authored.bothSides!.keyIdea };
}

export async function playBothSides(
  userId: string,
  dealVersionId: string,
  playLog: unknown,
  hand: "declarer" | "dummy",
  card: BridgeCard,
): Promise<BothSidesState> {
  const limit = defenceTrainerLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many submissions. Try again in ${limit.retryAfterSeconds} seconds.`);
  const authored = bothSidesDeal(dealVersionId);
  const deal = buildDefenceDeal(dealVersionId);
  const par = await parTricksFor(deal);
  const seat = hand === "declarer" ? deal.contract.declarer : deal.dummy;
  try {
    const prior = validateSoloLog(deal, playLog);
    const next = applySoloCard(deal, prior, seat, card as BridgeCard, par);
    return { ...next, dealVersionId, title: authored.title, keyIdea: authored.bothSides!.keyIdea };
  } catch (error) {
    if (error instanceof SoloPlayError) throw new HttpError(400, error.message);
    throw error;
  }
}

type Row = {
  id: string; learnerId: string; dealVersionId: string; status: string;
  playLog: unknown; postMortem: unknown; defenderTricks: number | null;
  result: string | null; beatContract: boolean | null;
  dealData: unknown; generatedMeta: unknown;
};

function publicState(row: Row, partnerSignal: DriveResult["partnerSignal"]) {
  const resolved = resolveDefenceDeal(row);
  const { deal } = resolved;
  const state = restoreState(deal, row.playLog as TrickCard[]);
  const complete = row.status === "complete";
  // Dummy is exposed only after the opening lead — until West has led, no
  // one may see North's cards (real bridge, and it's a blind-lead exercise).
  const dummyRevealed = complete || state.tricks.length > 0 || state.currentTrick.length > 0;
  const base = {
    attemptId: row.id,
    dealVersionId: row.dealVersionId,
    generated: isGeneratedVersion(row.dealVersionId),
    theme: resolved.theme,
    title: resolved.title,
    brief: resolved.brief,
    auctionNote: resolved.auctionNote,
    keyIdea: resolved.keyIdea,
    status: complete ? ("complete" as const) : ("in_progress" as const),
    contract: strainLabel(deal),
    turn: complete ? null : state.turn,
    yourHand: complete ? deal.hands.W : state.remainingHands.W,
    dummyRevealed,
    dummy: { seat: "N" as const, cards: dummyRevealed ? (complete ? deal.hands.N : state.remainingHands.N) : [] },
    tricks: state.tricks,
    currentTrick: state.currentTrick,
    legalCardKeys: state.turn === "W" ? legalMoves(state.remainingHands.W, state.currentTrick).map(cardKey) : [],
    partnerSignal,
    cardsPlayed: state.tricks.flatMap((t) => t.cards).concat(state.currentTrick).filter((p) => p.seat === "W").length,
  };
  if (!complete) return base;
  const analysis = row.postMortem as unknown as DealAnalysis;
  const yourPlays = analysis.plays.filter((p: TrickPlayAnalysis) => p.seat === "W");
  return {
    ...base,
    postMortem: analysis.plays,
    // All four original hands, so the client can render the same "walk through
    // this deal" trick-by-trick replay the placement result uses.
    hands: deal.hands,
    yourTricksLost: yourPlays.reduce((sum, p) => sum + p.tricksLost, 0),
    yourMistakes: yourPlays.filter((p) => !p.wasOptimal).length,
    defenderTricks: row.defenderTricks,
    parDefenderTricks: resolved.parDefenderTricks,
    beatContract: row.beatContract,
    result: row.result as "par" | "below_par",
  };
}

export async function startDefenceDeal(userId: string, dealVersionId: string) {
  const limit = defenceTrainerLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many defence attempts. Try again in ${limit.retryAfterSeconds} seconds.`);
  if (!defenceDealByVersion(dealVersionId)) throw new HttpError(404, "Defence deal not found");

  const deal = buildDefenceDeal(dealVersionId);
  const state = initPlayState(deal);
  const { partnerSignal } = await drive(deal, state); // West leads, so normally a no-op

  await prisma.defenceAttempt.deleteMany({ where: { learnerId: userId, dealVersionId, status: "in_progress" } });
  const row = await prisma.defenceAttempt.create({
    data: { learnerId: userId, dealVersionId, status: "in_progress", playLog: flatten(state) as unknown as Prisma.InputJsonValue },
  });
  return publicState(row, partnerSignal);
}

/**
 * Start a defence attempt on a freshly generated, difficulty-matched deal for
 * `themeSlug` (must be a weakness a West-defends skeleton covers). Deterministic
 * per learner + theme, so a retry gives the same hand until the weakness shifts.
 */
export async function startGeneratedDefenceDeal(
  userId: string,
  themeSlug: string,
  band: { min: number; max: number } = { min: 2, max: 4 },
) {
  const limit = defenceTrainerLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many defence attempts. Try again in ${limit.retryAfterSeconds} seconds.`);

  const skeleton: Skeleton | undefined = skeletonsForTheme(themeSlug).find((s) => s.learnerSeat === "W");
  if (!skeleton) throw new HttpError(404, "No generated defence deal for that weakness yet");

  let h = 2166136261;
  for (const ch of `${userId}:${themeSlug}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const seed = (h >>> 0) % 100000;
  const rated = await generateRatedDeal(skeleton, seed, { targetScore: band, maxSeeds: 12 });
  const contract = strainLabel(rated.deal);
  const meta: GeneratedDefenceMeta = {
    skeletonVersionId: skeleton.versionId,
    seed: rated.seed,
    themeSlug,
    title: skeleton.title,
    brief: `A fresh hand built for this weakness. You sit West and defend against ${contract}. Practise ${decisionPhrase(skeleton)}.`,
    auctionNote: `Uncontested bidding to ${contract}. A generated deal — read it from the cards, not the auction.`,
    keyIdea: `The decision: ${decisionPhrase(skeleton)}.`,
    parDefenderTricks: rated.verification.defenderParTricks,
    difficulty: rated.difficulty,
  };
  const dealVersionId = `${GEN_PREFIX}${skeleton.versionId}:${rated.seed}`;

  const deal = rated.deal;
  const state = initPlayState(deal);
  const { partnerSignal } = await drive(deal, state);

  await prisma.defenceAttempt.deleteMany({ where: { learnerId: userId, dealVersionId, status: "in_progress" } });
  const row = await prisma.defenceAttempt.create({
    data: {
      learnerId: userId,
      dealVersionId,
      status: "in_progress",
      playLog: flatten(state) as unknown as Prisma.InputJsonValue,
      dealData: deal as unknown as Prisma.InputJsonValue,
      generatedMeta: meta as unknown as Prisma.InputJsonValue,
    },
  });
  return publicState(row, partnerSignal);
}

export async function getDefenceAttempt(userId: string, attemptId: string) {
  const row = await prisma.defenceAttempt.findFirst({ where: { id: attemptId, learnerId: userId } });
  if (!row) throw new HttpError(404, "Defence attempt not found");
  return publicState(row, null);
}

export async function playDefenceCard(userId: string, attemptId: string, card: Card) {
  const limit = defenceTrainerLimiter.check(userId);
  if (!limit.allowed) throw new HttpError(429, `Too many defence submissions. Try again in ${limit.retryAfterSeconds} seconds.`);

  const row = await prisma.defenceAttempt.findFirst({ where: { id: attemptId, learnerId: userId } });
  if (!row) throw new HttpError(404, "Defence attempt not found");
  if (row.status !== "in_progress") throw new HttpError(409, "This defence deal is already complete");

  const { deal, parDefenderTricks } = resolveDefenceDeal(row);
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  if (state.turn !== "W") throw new HttpError(409, `It is ${SEAT_NAME[state.turn]}'s turn, not yours`);
  try {
    applyPlay(state, deal, "W", card);
  } catch (error) {
    if (error instanceof IllegalPlayError) throw new HttpError(400, error.message);
    throw error;
  }
  const { partnerSignal } = await drive(deal, state);
  const complete = isHandComplete(state);

  let postMortem: DealAnalysis | null = null;
  let defenderTricks: number | null = null;
  let result: "par" | "below_par" | null = null;
  let beatContract: boolean | null = null;
  if (complete) {
    postMortem = await analyzeDeal(deal, state.tricks, { seats: ["W", "E"] });
    defenderTricks = state.tricks.filter((t) => t.winner === "E" || t.winner === "W").length;
    result = defenderTricks >= parDefenderTricks ? "par" : "below_par";
    beatContract = defenderTricks > 13 - (6 + deal.contract.level);
  }

  const updated = await prisma.defenceAttempt.update({
    where: { id: row.id },
    data: {
      playLog: flatten(state) as unknown as Prisma.InputJsonValue,
      status: complete ? "complete" : "in_progress",
      postMortem: postMortem ? (postMortem as unknown as Prisma.InputJsonValue) : undefined,
      defenderTricks,
      result,
      beatContract,
      completedAt: complete ? new Date() : null,
    },
  });
  return publicState(updated, partnerSignal);
}
