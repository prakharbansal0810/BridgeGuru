import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { partnershipPracticeLimiter } from "../rateLimit";
import { dealForDate } from "../daily/dailyDeal";
import {
  applySoloCard,
  openingSoloState,
  parTricksFor,
  publicSoloState,
  soloContractLabel,
  SoloPlayError,
  validateSoloLog,
  type SoloDeclarerState,
} from "../bridge/soloDeclarerPlay";
import { analyzeDeal, type DealAnalysis } from "../bridge/analysis";
import { initPlayState, applyPlay } from "../bridge/playEngine";
import { cardKey, type Card, type Deal, type TrickCard } from "../bridge/types";

// Async full-deal partnership practice: one generated deal, both partners
// play it independently as declarer (bot plays E/W), then a side-by-side of
// where each partner's line matched the double-dummy optimum — the same
// "where do we actually differ" idea as the system card, on card play.

interface PartnerResult {
  playLog: TrickCard[];
  tricksMade?: number;
  tricksLost?: number;
  plays?: Array<{ trick: number; seat: string; card: string; best: string[]; optimal: boolean }>;
  completedAt?: string;
}
type Results = Record<string, PartnerResult>;

type Row = {
  id: string; partnershipId: string; createdById: string;
  dealData: unknown; contract: string; parTricks: number;
  results: unknown; status: string; createdAt: Date; completedAt: Date | null;
};

async function activePartnership(userId: string) {
  const row = await prisma.partnership.findFirst({
    where: { status: "active", OR: [{ inviterId: userId }, { partnerId: userId }] },
    include: {
      inviter: { select: { id: true, displayName: true } },
      partner: { select: { id: true, displayName: true } },
    },
  });
  if (!row) throw new HttpError(404, "You have no active partnership");
  return row;
}
function otherMember(p: Awaited<ReturnType<typeof activePartnership>>, userId: string) {
  return p.inviterId === userId ? p.partner : p.inviter;
}

// ---- views ----------------------------------------------------------------

type MemberStatus = "not_started" | "in_progress" | "done";

export interface PracticeSummary {
  id: string;
  contract: string;
  createdAt: string;
  status: "in_progress" | "complete";
  yourStatus: MemberStatus;
  partnerStatus: MemberStatus;
  headline: string | null;
}

const memberStatus = (r: PartnerResult | undefined): MemberStatus =>
  !r ? "not_started" : r.completedAt ? "done" : "in_progress";

function summaryOf(row: Row, userId: string, partnerId: string, partnerName: string): PracticeSummary {
  const results = (row.results ?? {}) as Results;
  const mine = results[userId];
  const theirs = results[partnerId];
  let headline: string | null = null;
  if (row.status === "complete" && mine?.tricksMade != null && theirs?.tricksMade != null) {
    const dm = mine.tricksLost ?? 0;
    const dt = theirs.tricksLost ?? 0;
    if (dm === 0 && dt === 0) headline = "You both found the best line.";
    else if (dm === 0) headline = `You nailed it; ${partnerName} lost ${dt} trick${dt === 1 ? "" : "s"}.`;
    else if (dt === 0) headline = `${partnerName} nailed it; you lost ${dm} trick${dm === 1 ? "" : "s"}.`;
    else headline = `Both off the line — you −${dm}, ${partnerName} −${dt}.`;
  }
  return {
    id: row.id,
    contract: row.contract,
    createdAt: row.createdAt.toISOString(),
    status: row.status === "complete" ? "complete" : "in_progress",
    yourStatus: memberStatus(mine),
    partnerStatus: memberStatus(theirs),
    headline,
  };
}

export interface PracticeComparison {
  id: string;
  contract: string;
  parTricks: number;
  you: { name: string; tricksMade: number; tricksLost: number };
  partner: { name: string; tricksMade: number; tricksLost: number };
  agreement: { sameCard: number; bothOptimal: number; youOnly: number; partnerOnly: number; neither: number; gradedTricks: number };
  rows: Array<{ trick: number; seat: string; your: string; partner: string; best: string[]; note: string }>;
  headline: string;
}

export interface PracticeState {
  id: string;
  mode: "play" | "waiting" | "comparison";
  contract: string;
  play?: SoloDeclarerState;
  waitingFor?: string;
  comparison?: PracticeComparison;
}

function buildComparison(row: Row, userId: string, partnerId: string, youName: string, partnerName: string): PracticeComparison {
  const results = (row.results ?? {}) as Results;
  const mine = results[userId]!;
  const theirs = results[partnerId]!;
  const myPlays = mine.plays ?? [];
  const theirPlays = theirs.plays ?? [];

  const agreement = { sameCard: 0, bothOptimal: 0, youOnly: 0, partnerOnly: 0, neither: 0, gradedTricks: myPlays.length };
  const rows: PracticeComparison["rows"] = [];
  for (let i = 0; i < myPlays.length; i++) {
    const mp = myPlays[i];
    const tp = theirPlays[i] ?? { trick: mp.trick, seat: mp.seat, card: "?", best: mp.best, optimal: false };
    const same = mp.card === tp.card;
    if (same) agreement.sameCard += 1;
    if (mp.optimal && tp.optimal) agreement.bothOptimal += 1;
    else if (mp.optimal) agreement.youOnly += 1;
    else if (tp.optimal) agreement.partnerOnly += 1;
    else agreement.neither += 1;
    if (!same || !mp.optimal || !tp.optimal) {
      rows.push({
        trick: mp.trick,
        seat: mp.seat,
        your: mp.card,
        partner: tp.card,
        best: mp.best,
        note: same
          ? mp.optimal ? "both best" : "same card, not best"
          : mp.optimal ? "you best" : tp.optimal ? "partner best" : "different, neither best",
      });
    }
  }

  const dm = mine.tricksLost ?? 0;
  const dt = theirs.tricksLost ?? 0;
  const headline =
    dm === 0 && dt === 0 ? "Same result, both on the double-dummy line — good partnership shape."
    : dm === dt ? `Both ${dm} trick${dm === 1 ? "" : "s"} off the best line.`
    : dm < dt ? `You were closer to the best line (−${dm} vs −${dt}). Talk through the tricks below.`
    : `${partnerName} was closer to the best line (−${dt} vs −${dm}). Talk through the tricks below.`;

  return {
    id: row.id,
    contract: row.contract,
    parTricks: row.parTricks,
    you: { name: youName, tricksMade: mine.tricksMade ?? 0, tricksLost: dm },
    partner: { name: partnerName, tricksMade: theirs.tricksMade ?? 0, tricksLost: dt },
    agreement,
    rows,
    headline,
  };
}

// ---- API ----------------------------------------------------------------

export async function listPractices(userId: string): Promise<{ partnerName: string; practices: PracticeSummary[] }> {
  const p = await activePartnership(userId);
  const other = otherMember(p, userId);
  const rows = (await prisma.partnershipPractice.findMany({
    where: { partnershipId: p.id },
    orderBy: { createdAt: "desc" },
    take: 30,
  })) as Row[];
  return { partnerName: other.displayName, practices: rows.map((r) => summaryOf(r, userId, other.id, other.displayName)) };
}

export async function startPractice(userId: string): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many practice deals — try again shortly.");
  const p = await activePartnership(userId);

  const open = await prisma.partnershipPractice.count({ where: { partnershipId: p.id, status: "in_progress" } });
  if (open >= 5) throw new HttpError(409, "You have several practice deals on the go — finish some first.");

  const deal = dealForDate(`ptpractice-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const par = await parTricksFor(deal);
  const row = (await prisma.partnershipPractice.create({
    data: {
      partnershipId: p.id,
      createdById: userId,
      dealData: deal as unknown as Prisma.InputJsonValue,
      contract: soloContractLabel(deal),
      parTricks: par,
    },
  })) as Row;
  return getPractice(userId, row.id);
}

export async function getPractice(userId: string, id: string): Promise<PracticeState> {
  const p = await activePartnership(userId);
  const row = (await prisma.partnershipPractice.findFirst({ where: { id, partnershipId: p.id } })) as Row | null;
  if (!row) throw new HttpError(404, "Practice deal not found");
  const other = otherMember(p, userId);
  const deal = row.dealData as Deal;
  const results = (row.results ?? {}) as Results;
  const mine = results[userId];
  const theirs = results[other.id];

  if (row.status === "complete" && mine?.completedAt && theirs?.completedAt) {
    return {
      id: row.id,
      mode: "comparison",
      contract: row.contract,
      comparison: buildComparison(row, userId, other.id, "You", other.displayName),
    };
  }
  if (mine?.completedAt) {
    return { id: row.id, mode: "waiting", contract: row.contract, waitingFor: other.displayName };
  }
  const log = mine?.playLog ?? [];
  const play = log.length
    ? publicSoloState(deal, validateSoloLog(deal, log), row.parTricks)
    : openingSoloState(deal, row.parTricks);
  return { id: row.id, mode: "play", contract: row.contract, play };
}

export async function playPractice(
  userId: string,
  id: string,
  hand: "declarer" | "dummy",
  card: Card,
): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many moves — slow down.");
  const p = await activePartnership(userId);
  const row = (await prisma.partnershipPractice.findFirst({ where: { id, partnershipId: p.id } })) as Row | null;
  if (!row) throw new HttpError(404, "Practice deal not found");
  const other = otherMember(p, userId);
  const deal = row.dealData as Deal;
  const results = { ...((row.results ?? {}) as Results) };
  if (results[userId]?.completedAt) throw new HttpError(409, "You've already finished this deal");

  const seat = hand === "declarer" ? deal.contract.declarer : deal.dummy;
  // Before the learner's first card, the base log is the defenders driven to
  // the first learner turn (the opening lead) — not an empty log, where the
  // opening leader would still be on play.
  const prior = results[userId]?.playLog ?? openingSoloState(deal, row.parTricks).playLog;
  let next: SoloDeclarerState;
  try {
    next = applySoloCard(deal, validateSoloLog(deal, prior), seat, card, row.parTricks);
  } catch (error) {
    if (error instanceof SoloPlayError) throw new HttpError(400, error.message);
    throw error;
  }

  const entry: PartnerResult = { playLog: next.playLog };
  if (next.status === "complete") {
    const state = initPlayState(deal);
    for (const pl of next.playLog) applyPlay(state, deal, pl.seat, pl.card);
    const analysis: DealAnalysis = await analyzeDeal(deal, state.tricks, { seats: [deal.contract.declarer, deal.dummy] });
    entry.tricksMade = next.tricksMade ?? 0;
    entry.tricksLost = analysis.totalTricksLost;
    entry.plays = analysis.plays.map((pl) => ({
      trick: pl.trickNumber,
      seat: pl.seat,
      card: cardKey(pl.cardPlayed),
      best: pl.betterCards.map(cardKey),
      optimal: pl.wasOptimal,
    }));
    entry.completedAt = new Date().toISOString();
  }
  results[userId] = entry;

  const bothDone = !!results[userId]?.completedAt && !!results[other.id]?.completedAt;
  await prisma.partnershipPractice.update({
    where: { id: row.id },
    data: {
      results: results as unknown as Prisma.InputJsonValue,
      status: bothDone ? "complete" : "in_progress",
      completedAt: bothDone ? new Date() : null,
    },
  });
  return getPractice(userId, id);
}
