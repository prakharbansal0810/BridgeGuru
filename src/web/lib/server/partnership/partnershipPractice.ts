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
import { applyPlay, initPlayState, isHandComplete, legalMoves, IllegalPlayError, type PlayState } from "../bridge/playEngine";
import { cardKey, type Card, type Deal, type Seat, type TrickCard } from "../bridge/types";
import { getWeaknessProfile } from "../improve/weaknessProfile";
import { skeletonsForTheme, generateRatedDeal, ddBestCard } from "../bridge/dealGen";
import { emitPracticeChange } from "./practiceEvents";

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
  // coop_defence / coop_declarer only
  seats?: Record<string, "W" | "E" | "S" | "N">;
  sharedLog?: TrickCard[];
  sharedResult?: {
    /** Tricks your partnership took. */
    sideTricks: number;
    /** For defence: tricks that beat the contract. For declarer: the contract requirement. */
    parTricks: number;
    /** Defeated the contract (defence) / made it (declarer). */
    made: boolean;
    plays: Array<{ trick: number; seat: string; card: string; best: string[]; optimal: boolean }>;
  };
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
  kind: PracticeKind;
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
  const coop = row.kind === "coop_defence" || row.kind === "coop_declarer";
  const results = (row.results ?? {}) as Results;
  const mine = results[userId];
  const theirs = results[partnerId];

  let headline: string | null = null;
  let yourStatus: MemberStatus = "not_started";
  let partnerStatus: MemberStatus = "not_started";

  if (coop) {
    const sr = meta.sharedResult;
    if (row.status === "complete" && sr) {
      const gap = Math.abs(sr.parTricks - sr.sideTricks);
      if (row.kind === "coop_declarer") {
        headline = sr.made
          ? `Made it — ${sr.sideTricks} tricks${gap ? ` (+${gap})` : ""}.`
          : `Down ${gap} — ${sr.sideTricks} of ${sr.parTricks}.`;
      } else {
        headline = sr.made
          ? `Beaten it — ${sr.sideTricks} tricks (needed ${sr.parTricks}).`
          : gap === 0
            ? `Par defence: ${sr.sideTricks} tricks. Contract made.`
            : `${sr.sideTricks} tricks, ${gap} short of beating it.`;
      }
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
    kind: row.kind as PracticeKind,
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

export interface CoopView {
  /** "defence" — you + partner defend W/E; "declarer" — you + partner run S/N. */
  role: "defence" | "declarer";
  status: "in_progress" | "complete";
  yourSeat: Seat;
  partnerSeat: Seat;
  turnSeat: Seat | null;
  turnIsYou: boolean;
  turnLabel: string;
  yourHand: Card[];
  /** Defence only: false until the opening lead — `otherHand.cards` (dummy) is empty while so. */
  dummyRevealed: boolean;
  /** The other hand your side is playing — dummy (defence, face down until the lead) or partner's declaring hand. */
  otherHand: { seat: Seat; cards: Card[] };
  currentTrick: TrickCard[];
  tricks: PlayState["tricks"];
  legalCardKeys: string[];
  /** Tricks your partnership has taken so far. */
  yourSideTricks: number;
  /** The target: for defence, tricks that beat the contract; for declarer, the contract's requirement. */
  parTricks: number;
  tricksPlayed: number;
  /** present when status === "complete" */
  result?: PracticeMeta["sharedResult"];
}
/** @deprecated kept as an alias for existing imports */
export type CoopDefenceView = CoopView;

export type PracticeKind = "solo_declarer" | "coop_defence" | "coop_declarer";

export interface PracticeState {
  id: string;
  kind: PracticeKind;
  mode: "play" | "waiting" | "comparison";
  contract: string;
  themeLabel: string | null;
  play?: SoloDeclarerState;
  coop?: CoopView;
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

  if (row.kind === "coop_defence" || row.kind === "coop_declarer") {
    return {
      id: row.id,
      kind: row.kind,
      mode: row.status === "complete" ? "comparison" : "play",
      contract: row.contract,
      themeLabel,
      coop: coopView(deal, row, userId, other.id),
    };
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

// ---- co-op play: both partners play one deal, in turn -------------------
// coop_defence  → partners hold W + E, the bot declares (double-dummy).
// coop_declarer → partners hold S + N, the bot defends (double-dummy).

const SEAT_LABEL: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };

function restoreShared(deal: Deal, log: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const pl of log) applyPlay(state, deal, pl.seat, pl.card);
  return state;
}
const flattenState = (s: PlayState): TrickCard[] => [...s.tricks.flatMap((t) => t.cards), ...s.currentTrick];

/** Which two seats the partners hold, for a coop kind. */
const humanSeatsFor = (kind: string): [Seat, Seat] => (kind === "coop_declarer" ? ["S", "N"] : ["W", "E"]);

/** Drive every bot seat (double-dummy) until a human is on turn or the hand ends. */
async function driveBotSeats(deal: Deal, state: PlayState, humans: [Seat, Seat]): Promise<void> {
  while (!isHandComplete(state) && !humans.includes(state.turn)) {
    applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }
}

function coopView(deal: Deal, row: Row, userId: string, partnerId: string): CoopView {
  const meta = (row.meta ?? {}) as PracticeMeta;
  const [h1, h2] = humanSeatsFor(row.kind);
  const yourSeat = (meta.seats?.[userId] as Seat) ?? h1;
  const partnerSeat = (meta.seats?.[partnerId] as Seat) ?? (yourSeat === h1 ? h2 : h1);
  const isDeclarer = row.kind === "coop_declarer";
  const state = restoreShared(deal, meta.sharedLog ?? []);
  const complete = isHandComplete(state);
  const yourSideTricks = state.tricks.filter((t) => t.winner === h1 || t.winner === h2).length;
  const turnSeat = complete ? null : state.turn;
  const turnIsYou = turnSeat === yourSeat;
  const botLabel = isDeclarer ? "The defence (bot) to play" : "Declarer (bot) to play";
  const turnLabel = complete
    ? "Hand over"
    : turnIsYou
      ? "Your turn"
      : turnSeat === partnerSeat
        ? `Waiting on your partner (${SEAT_LABEL[partnerSeat]})`
        : botLabel;
  const hand = (seat: Seat) => (complete ? deal.hands[seat] : state.remainingHands[seat]);
  // On defence, dummy (North) stays face down until the opening lead is made.
  const dummyRevealed = complete || state.tricks.length > 0 || state.currentTrick.length > 0;
  return {
    role: isDeclarer ? "declarer" : "defence",
    status: complete ? "complete" : "in_progress",
    yourSeat,
    partnerSeat,
    turnSeat,
    turnIsYou,
    turnLabel,
    yourHand: hand(yourSeat),
    dummyRevealed,
    // Declarer: your partner's declaring hand (both partners see both hands).
    // Defence: dummy (North) — withheld until the opening lead.
    otherHand: isDeclarer
      ? { seat: partnerSeat, cards: hand(partnerSeat) }
      : { seat: "N", cards: dummyRevealed ? hand("N") : [] },
    currentTrick: state.currentTrick,
    tricks: state.tricks,
    legalCardKeys: turnIsYou ? legalMoves(state.remainingHands[yourSeat], state.currentTrick).map(cardKey) : [],
    yourSideTricks,
    parTricks: row.parTricks,
    tricksPlayed: state.tricks.length,
    result: complete ? meta.sharedResult : undefined,
  };
}

async function startCoop(userId: string, kind: "coop_defence" | "coop_declarer"): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many practice deals — try again shortly.");
  const p = await activePartnership(userId);
  const other = otherMember(p, userId);
  const open = await prisma.partnershipPractice.count({ where: { partnershipId: p.id, status: "in_progress" } });
  if (open >= 5) throw new HttpError(409, "You have several practice deals on the go — finish some first.");

  // A full deal, South declaring. For coop_defence the partners sit W/E; for
  // coop_declarer they sit S/N (the creator gets South, the declarer).
  const deal = dealForDate(`${kind}-${p.id}-${Date.now()}-${Math.random().toString(36).slice(2)}`);
  const need = 6 + deal.contract.level;
  // What the partnership is shooting for: declarer must reach `need`; the
  // defence must reach `14 - need` (one more than they can be held to).
  const parTricks = kind === "coop_declarer" ? need : 14 - need;
  const [h1, h2] = humanSeatsFor(kind);
  const seats = kind === "coop_declarer"
    ? { [userId]: "S" as const, [other.id]: "N" as const }
    : { [userId]: "W" as const, [other.id]: "E" as const };

  // Play the bot seats up to the first human turn (for coop_declarer the
  // opening lead is a bot; for coop_defence West leads and is a human, so
  // this is usually a no-op).
  const state = initPlayState(deal);
  await driveBotSeats(deal, state, [h1, h2]);

  const row = (await prisma.partnershipPractice.create({
    data: {
      partnershipId: p.id,
      createdById: userId,
      kind,
      dealData: deal as unknown as Prisma.InputJsonValue,
      contract: soloContractLabel(deal),
      parTricks,
      meta: { seats, sharedLog: flattenState(state) } as unknown as Prisma.InputJsonValue,
    },
  })) as Row;
  return getPractice(userId, row.id);
}

export const startCoopDefence = (userId: string) => startCoop(userId, "coop_defence");
export const startCoopDeclarer = (userId: string) => startCoop(userId, "coop_declarer");

/** Play one card from your seat in a co-op deal (defence or declarer). */
export async function playCoopCard(userId: string, id: string, card: Card): Promise<PracticeState> {
  if (!partnershipPracticeLimiter.check(userId).allowed) throw new HttpError(429, "Too many moves — slow down.");
  const p = await activePartnership(userId);
  const row = (await prisma.partnershipPractice.findFirst({ where: { id, partnershipId: p.id } })) as Row | null;
  if (!row || (row.kind !== "coop_defence" && row.kind !== "coop_declarer")) throw new HttpError(404, "Co-op deal not found");
  if (row.status === "complete") throw new HttpError(409, "This deal is already complete");

  const deal = row.dealData as Deal;
  const meta = { ...((row.meta ?? {}) as PracticeMeta) };
  const [h1, h2] = humanSeatsFor(row.kind);
  const yourSeat = (meta.seats?.[userId] as Seat) ?? h1;
  const state = restoreShared(deal, meta.sharedLog ?? []);
  if (isHandComplete(state)) throw new HttpError(409, "This deal is already complete");
  if (state.turn !== yourSeat) throw new HttpError(409, `It is ${SEAT_LABEL[state.turn]}'s turn, not yours`);
  try {
    applyPlay(state, deal, yourSeat, card);
  } catch (error) {
    if (error instanceof IllegalPlayError) throw new HttpError(400, error.message);
    throw error;
  }
  await driveBotSeats(deal, state, [h1, h2]);

  meta.sharedLog = flattenState(state);
  let status = row.status;
  if (isHandComplete(state)) {
    const analysis = await analyzeDeal(deal, state.tricks, { seats: [h1, h2] });
    const sideTricks = state.tricks.filter((t) => t.winner === h1 || t.winner === h2).length;
    const need = 6 + deal.contract.level;
    meta.sharedResult = {
      sideTricks,
      parTricks: row.kind === "coop_declarer" ? need : 14 - need,
      made: row.kind === "coop_declarer" ? sideTricks >= need : sideTricks >= 14 - need,
      plays: analysis.plays.map((pl) => ({ trick: pl.trickNumber, seat: pl.seat, card: cardKey(pl.cardPlayed), best: pl.betterCards.map(cardKey), optimal: pl.wasOptimal })),
    };
    status = "complete";
  }
  await prisma.partnershipPractice.update({
    where: { id: row.id },
    data: { meta: meta as unknown as Prisma.InputJsonValue, status, completedAt: status === "complete" ? new Date() : null },
  });
  emitPracticeChange(id);
  return getPractice(userId, id);
}

/** @deprecated use playCoopCard */
export const playCoopDefence = playCoopCard;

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
  emitPracticeChange(id);
  return getPractice(userId, id);
}
