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
import { solveBoard } from "../bridge/doubleDummy";
import { applyPlay, initPlayState, isHandComplete, legalMoves, IllegalPlayError, type PlayState } from "../bridge/playEngine";
import { cardKey, type Card, type Deal, type Seat, type TrickCard } from "../bridge/types";
import { getWeaknessProfile } from "../improve/weaknessProfile";
import { skeletonsForTheme, generateRatedDeal, ddBestCard } from "../bridge/dealGen";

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

interface PracticeMeta {
  theme?: string;
  themeLabel?: string;
  // coop_defence only
  seats?: Record<string, "W" | "E">;
  sharedLog?: TrickCard[];
  sharedResult?: { defenderTricks: number; parDefenderTricks: number; beatContract: boolean; plays: Array<{ trick: number; seat: string; card: string; best: string[]; optimal: boolean }> };
}

type Row = {
  id: string; partnershipId: string; createdById: string;
  kind: string; dealData: unknown; contract: string; parTricks: number;
  results: unknown; meta: unknown; status: string; createdAt: Date; completedAt: Date | null;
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
  kind: "solo_declarer" | "coop_defence";
  contract: string;
  themeLabel: string | null;
  createdAt: string;
  status: "in_progress" | "complete";
  yourStatus: MemberStatus;
  partnerStatus: MemberStatus;
  headline: string | null;
}

const memberStatus = (r: PartnerResult | undefined): MemberStatus =>
  !r ? "not_started" : r.completedAt ? "done" : "in_progress";

function summaryOf(row: Row, userId: string, partnerId: string, partnerName: string): PracticeSummary {
  const meta = (row.meta ?? {}) as PracticeMeta;
  const coop = row.kind === "coop_defence";
  const results = (row.results ?? {}) as Results;
  const mine = results[userId];
  const theirs = results[partnerId];

  let headline: string | null = null;
  let yourStatus: MemberStatus = "not_started";
  let partnerStatus: MemberStatus = "not_started";

  if (coop) {
    const sr = meta.sharedResult;
    if (row.status === "complete" && sr) {
      const short = sr.parDefenderTricks - sr.defenderTricks;
      headline = sr.beatContract
        ? `Beaten it — ${sr.defenderTricks} tricks (par ${sr.parDefenderTricks}).`
        : short <= 0
          ? `Par defence: ${sr.defenderTricks} tricks. Contract made.`
          : `${sr.defenderTricks} tricks, ${short} short of best defence.`;
      yourStatus = partnerStatus = "done";
    } else {
      const inProgress = (meta.sharedLog?.length ?? 0) > 0;
      yourStatus = partnerStatus = inProgress ? "in_progress" : "not_started";
    }
  } else {
    if (row.status === "complete" && mine?.tricksMade != null && theirs?.tricksMade != null) {
      const dm = mine.tricksLost ?? 0;
      const dt = theirs.tricksLost ?? 0;
      if (dm === 0 && dt === 0) headline = "You both found the best line.";
      else if (dm === 0) headline = `You nailed it; ${partnerName} lost ${dt} trick${dt === 1 ? "" : "s"}.`;
      else if (dt === 0) headline = `${partnerName} nailed it; you lost ${dm} trick${dm === 1 ? "" : "s"}.`;
      else headline = `Both off the line — you −${dm}, ${partnerName} −${dt}.`;
    }
    yourStatus = memberStatus(mine);
    partnerStatus = memberStatus(theirs);
  }

  return {
    id: row.id,
    kind: coop ? "coop_defence" : "solo_declarer",
    contract: row.contract,
    themeLabel: meta.themeLabel ?? null,
    createdAt: row.createdAt.toISOString(),
    status: row.status === "complete" ? "complete" : "in_progress",
    yourStatus,
    partnerStatus,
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

export interface CoopDefenceView {
  status: "in_progress" | "complete";
  yourSeat: "W" | "E";
  turnSeat: Seat | null;
  turnIsYou: boolean;
  turnLabel: string;
  yourHand: Card[];
  dummy: { seat: Seat; cards: Card[] };
  currentTrick: TrickCard[];
  tricks: PlayState["tricks"];
  legalCardKeys: string[];
  defenderTricks: number;
  parDefenderTricks: number;
  tricksPlayed: number;
  /** present when status === "complete" */
  result?: PracticeMeta["sharedResult"];
}

export interface PracticeState {
  id: string;
  kind: "solo_declarer" | "coop_defence";
  mode: "play" | "waiting" | "comparison";
  contract: string;
  themeLabel: string | null;
  play?: SoloDeclarerState;
  coop?: CoopDefenceView;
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

/**
 * A mistake theme both partners are weak on that a declarer skeleton
 * covers, ranked by combined tricks bled. Null if there's no overlap.
 */
async function sharedWeaknessSkeleton(aId: string, bId: string) {
  const [pa, pb] = await Promise.all([getWeaknessProfile(aId), getWeaknessProfile(bId)]);
  const bBled = new Map(pb.cardPlay.themes.map((t) => [t.slug, t.tricksBled]));
  const shared = pa.cardPlay.themes
    .filter((t) => bBled.has(t.slug))
    .map((t) => ({ slug: t.slug, label: t.label, combined: t.tricksBled + (bBled.get(t.slug) ?? 0) }))
    .sort((x, y) => y.combined - x.combined);
  for (const s of shared) {
    const skeleton = skeletonsForTheme(s.slug).find((sk) => sk.learnerSeat === "S" || sk.learnerSeat === "N");
    if (skeleton) return { skeleton, label: s.label, slug: s.slug };
  }
  return null;
}

export async function startPractice(userId: string, opts: { targeted?: boolean } = {}): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many practice deals — try again shortly.");
  const p = await activePartnership(userId);
  const other = otherMember(p, userId);

  const open = await prisma.partnershipPractice.count({ where: { partnershipId: p.id, status: "in_progress" } });
  if (open >= 5) throw new HttpError(409, "You have several practice deals on the go — finish some first.");

  let deal: Deal;
  let meta: PracticeMeta = {};
  if (opts.targeted) {
    const shared = await sharedWeaknessSkeleton(userId, other.id);
    if (!shared) throw new HttpError(409, "No card-play weakness you both share yet — play some hands first, or deal a plain hand.");
    const rated = await generateRatedDeal(shared.skeleton, Math.floor(Math.random() * 1_000_000), { maxSeeds: 8 });
    deal = rated.deal;
    meta = { theme: shared.slug, themeLabel: shared.label };
  } else {
    deal = dealForDate(`ptpractice-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  }

  const par = await parTricksFor(deal);
  const row = (await prisma.partnershipPractice.create({
    data: {
      partnershipId: p.id,
      createdById: userId,
      dealData: deal as unknown as Prisma.InputJsonValue,
      contract: soloContractLabel(deal),
      parTricks: par,
      meta: meta as unknown as Prisma.InputJsonValue,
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
  const meta = (row.meta ?? {}) as PracticeMeta;
  const themeLabel = meta.themeLabel ?? null;

  if (row.kind === "coop_defence") {
    return { id: row.id, kind: "coop_defence", mode: row.status === "complete" ? "comparison" : "play", contract: row.contract, themeLabel, coop: coopView(deal, row, userId, other.id) };
  }

  const results = (row.results ?? {}) as Results;
  const mine = results[userId];
  const theirs = results[other.id];

  if (row.status === "complete" && mine?.completedAt && theirs?.completedAt) {
    return {
      id: row.id,
      kind: "solo_declarer",
      mode: "comparison",
      contract: row.contract,
      themeLabel,
      comparison: buildComparison(row, userId, other.id, "You", other.displayName),
    };
  }
  if (mine?.completedAt) {
    return { id: row.id, kind: "solo_declarer", mode: "waiting", contract: row.contract, themeLabel, waitingFor: other.displayName };
  }
  const log = mine?.playLog ?? [];
  const play = log.length
    ? publicSoloState(deal, validateSoloLog(deal, log), row.parTricks)
    : openingSoloState(deal, row.parTricks);
  return { id: row.id, kind: "solo_declarer", mode: "play", contract: row.contract, themeLabel, play };
}

// ---- co-op defence: both partners defend one deal, in turn ---------------

const SEAT_LABEL: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };

function restoreDefence(deal: Deal, log: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const pl of log) applyPlay(state, deal, pl.seat, pl.card);
  return state;
}
const flattenState = (s: PlayState): TrickCard[] => [...s.tricks.flatMap((t) => t.cards), ...s.currentTrick];

/** Advance North & South (double-dummy) until a defender is on turn or the hand ends. */
async function driveDeclaringSide(deal: Deal, state: PlayState): Promise<void> {
  while (!isHandComplete(state) && (state.turn === "N" || state.turn === "S")) {
    applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }
}

function coopView(deal: Deal, row: Row, userId: string, partnerId: string): CoopDefenceView {
  const meta = (row.meta ?? {}) as PracticeMeta;
  const yourSeat = meta.seats?.[userId] ?? "W";
  const state = restoreDefence(deal, meta.sharedLog ?? []);
  const complete = isHandComplete(state);
  const defenderTricks = state.tricks.filter((t) => t.winner === "E" || t.winner === "W").length;
  const turnSeat = complete ? null : state.turn;
  const turnIsYou = turnSeat === yourSeat;
  const partnerSeat = meta.seats?.[partnerId] ?? (yourSeat === "W" ? "E" : "W");
  const turnLabel = complete
    ? "Hand over"
    : turnIsYou
      ? "Your turn"
      : turnSeat === partnerSeat
        ? "Waiting on your partner"
        : "Declarer (bot) to play";
  return {
    status: complete ? "complete" : "in_progress",
    yourSeat,
    turnSeat,
    turnIsYou,
    turnLabel,
    yourHand: complete ? deal.hands[yourSeat] : state.remainingHands[yourSeat],
    dummy: { seat: "N", cards: complete ? deal.hands.N : state.remainingHands.N },
    currentTrick: state.currentTrick,
    tricks: state.tricks,
    legalCardKeys: turnIsYou ? legalMoves(state.remainingHands[yourSeat], state.currentTrick).map(cardKey) : [],
    defenderTricks,
    parDefenderTricks: row.parTricks,
    tricksPlayed: state.tricks.length,
    result: complete ? meta.sharedResult : undefined,
  };
}

export async function startCoopDefence(userId: string): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many practice deals — try again shortly.");
  const p = await activePartnership(userId);
  const other = otherMember(p, userId);

  const open = await prisma.partnershipPractice.count({ where: { partnershipId: p.id, status: "in_progress" } });
  if (open >= 5) throw new HttpError(409, "You have several practice deals on the go — finish some first.");

  // A full deal with South declaring, so West & East (the partners) defend.
  const deal = dealForDate(`coopdef-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const solved = await solveBoard(deal.hands, deal.contract.strain, deal.openingLeader, []);
  const parDefenderTricks = 13 - Math.max(...solved.map((c) => c.tricksRemaining));

  const row = (await prisma.partnershipPractice.create({
    data: {
      partnershipId: p.id,
      createdById: userId,
      kind: "coop_defence",
      dealData: deal as unknown as Prisma.InputJsonValue,
      contract: soloContractLabel(deal),
      parTricks: parDefenderTricks,
      meta: { seats: { [userId]: "W", [other.id]: "E" }, sharedLog: [] } as unknown as Prisma.InputJsonValue,
    },
  })) as Row;
  return getPractice(userId, row.id);
}

export async function playCoopDefence(userId: string, id: string, card: Card): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many moves — slow down.");
  const p = await activePartnership(userId);
  const row = (await prisma.partnershipPractice.findFirst({ where: { id, partnershipId: p.id } })) as Row | null;
  if (!row || row.kind !== "coop_defence") throw new HttpError(404, "Co-op defence deal not found");
  if (row.status === "complete") throw new HttpError(409, "This deal is already complete");

  const deal = row.dealData as Deal;
  const meta = { ...((row.meta ?? {}) as PracticeMeta) };
  const yourSeat = meta.seats?.[userId] ?? "W";
  const state = restoreDefence(deal, meta.sharedLog ?? []);
  if (isHandComplete(state)) throw new HttpError(409, "This deal is already complete");
  if (state.turn !== yourSeat) throw new HttpError(409, `It is ${SEAT_LABEL[state.turn]}'s turn, not yours`);
  try {
    applyPlay(state, deal, yourSeat, card);
  } catch (error) {
    if (error instanceof IllegalPlayError) throw new HttpError(400, error.message);
    throw error;
  }
  await driveDeclaringSide(deal, state);

  meta.sharedLog = flattenState(state);
  let status = row.status;
  if (isHandComplete(state)) {
    const analysis = await analyzeDeal(deal, state.tricks, { seats: ["W", "E"] });
    const defenderTricks = state.tricks.filter((t) => t.winner === "E" || t.winner === "W").length;
    meta.sharedResult = {
      defenderTricks,
      parDefenderTricks: row.parTricks,
      beatContract: defenderTricks > 13 - (6 + deal.contract.level),
      plays: analysis.plays.map((pl) => ({ trick: pl.trickNumber, seat: pl.seat, card: cardKey(pl.cardPlayed), best: pl.betterCards.map(cardKey), optimal: pl.wasOptimal })),
    };
    status = "complete";
  }
  await prisma.partnershipPractice.update({
    where: { id: row.id },
    data: { meta: meta as unknown as Prisma.InputJsonValue, status, completedAt: status === "complete" ? new Date() : null },
  });
  return getPractice(userId, id);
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
