import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { countingTrainerLimiter } from "../rateLimit";
import { applyPlay, initPlayState, isHandComplete } from "../bridge/playEngine";
import { ddBestCard } from "../bridge/dealGen";
import { makeDeck, SEATS, SUITS, type Card, type Deal, type Seat, type Suit, type Trick, type TrickCard } from "../bridge/types";

// The counting trainer. One deal is dealt at random, played out double-dummy,
// and frozen at several points in the play; at each the learner answers a
// number — "how many spades does West hold now?", "how many tricks will your
// side take?" — the master card-play skill nobody drills. The learner sits
// South (declarer); North is dummy and visible.

const QUESTION_COUNT = 8;

export type CountingMode = "review" | "memory";

// Which trick each of the 8 questions is frozen after.
//  - review: the record is on screen, so it can start deep.
//  - memory: the learner watches the new tricks animate then answers from
//    memory, so it starts shallow and ramps with their recent accuracy.
const REVIEW_FREEZES = [1, 2, 4, 5, 7, 9, 10, 11];
// Memory mode always shows a real opening burst before the first question — never
// "one trick then answer". The gaps between later freezes tighten to one trick
// (by then you're maintaining a count, not building it). Higher level = a longer
// chunk to hold before the first checkpoint.
const MEMORY_FREEZES: Record<number, number[]> = {
  1: [3, 5, 7, 9, 10, 11, 12],
  2: [3, 6, 8, 9, 10, 11, 12],
  3: [3, 7, 9, 10, 11, 12],
};

/** 1 (new / struggling) … 3 (reliable), from the last few finished memory drills. */
async function memoryLevel(learnerId: string): Promise<number> {
  const recent = await prisma.countingSession.findMany({
    where: { learnerId, mode: "memory", status: "complete" },
    orderBy: { completedAt: "desc" },
    take: 5,
    select: { score: true, total: true },
  });
  if (recent.length < 2) return 1;
  const rate = recent.reduce((s, r) => s + (r.total ? r.score / r.total : 0), 0) / recent.length;
  return rate >= 0.75 ? 3 : rate >= 0.5 ? 2 : 1;
}
const SUIT_NAME: Record<Suit, string> = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
const SEAT_NAME: Record<Seat, string> = { N: "North", E: "East", S: "South", W: "West" };
const SUIT_GLYPH: Record<Suit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };

type QType = "suit_count" | "suit_unseen" | "trumps_out" | "tricks_won" | "total_tricks";

interface Question {
  index: number;
  type: QType;
  prompt: string;
  freezeAfterTrick: number; // number of complete tricks already played
  answer: number;
  explanation: string;
}
interface Response {
  index: number;
  value: number;
  correct: boolean;
}

// ---- seeded RNG (same mixer as dealGen / dealBuilder) --------------------------
function seededRandom(seed: number): () => number {
  let value = seed >>> 0;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function shuffle<T>(values: T[], rand: () => number): T[] {
  for (let i = values.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [values[i], values[j]] = [values[j], values[i]];
  }
  return values;
}

// Weighted toward suit contracts (majors especially), so the trump-count
// questions come up often; a third of drills are still notrump.
const STRAIN_POOL: Array<Suit | "NT"> = ["NT", "NT", "S", "S", "H", "H", "D", "C"];

/** A random full deal — South declares, North is dummy, West on lead. */
function randomDeal(rand: () => number): Deal {
  const deck = shuffle(makeDeck(), rand);
  const hands: Record<Seat, Card[]> = { N: [], E: [], S: [], W: [] };
  SEATS.forEach((seat, i) => {
    hands[seat] = deck.slice(i * 13, i * 13 + 13).sort((a, b) => SUITS.indexOf(a.suit) - SUITS.indexOf(b.suit) || b.rank - a.rank);
  });
  const strain = STRAIN_POOL[Math.floor(rand() * STRAIN_POOL.length)];
  // Read as real game contracts: 3NT, 4 of a major, 5 of a minor.
  const level = strain === "NT" ? 3 : strain === "S" || strain === "H" ? 4 : 5;
  return {
    hands,
    contract: { level, strain, declarer: "S" },
    dummy: "N",
    openingLeader: "W",
    decisionPoint: { type: "finesse", suit: strain === "NT" ? "S" : strain },
  };
}

async function playOut(deal: Deal): Promise<Trick[]> {
  const state = initPlayState(deal);
  let guard = 0;
  while (!isHandComplete(state) && guard++ < 60) {
    applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  }
  return state.tricks;
}

const flat = (tricks: Trick[]): TrickCard[] => tricks.flatMap((t) => t.cards);
const countSuit = (cards: Card[], suit: Suit): number => cards.filter((c) => c.suit === suit).length;

/** A seat's holding after `beforeTricks` complete tricks. */
function holdingAfter(deal: Deal, tricks: Trick[], beforeTricks: number, seat: Seat): Card[] {
  const played = new Set(flat(tricks.slice(0, beforeTricks)).filter((p) => p.seat === seat).map((p) => `${p.card.suit}${p.card.rank}`));
  return deal.hands[seat].filter((c) => !played.has(`${c.suit}${c.rank}`));
}

function nsTricks(tricks: Trick[], upto: number): number {
  return tricks.slice(0, upto).filter((t) => t.winner === "N" || t.winner === "S").length;
}

/** Build one question of a given type frozen after `t` complete tricks. */
function buildQuestion(deal: Deal, tricks: Trick[], t: number, type: QType, index: number, rand: () => number): Question {
  const base = { index, type, freezeAfterTrick: t };
  const playedUpTo = flat(tricks.slice(0, t));
  const trump: Suit | null = deal.contract.strain === "NT" ? null : deal.contract.strain;
  const suitWord = (s: Suit): string => (s === trump ? "trumps" : SUIT_NAME[s]);

  if (type === "trumps_out" && trump) {
    const youNow = countSuit(holdingAfter(deal, tricks, t, "S"), trump);
    const dummyNow = countSuit(holdingAfter(deal, tricks, t, "N"), trump);
    const playedTotal = playedUpTo.filter((p) => p.card.suit === trump).length;
    const answer = 13 - youNow - dummyNow - playedTotal;
    return {
      ...base,
      prompt: `How many trumps (${SUIT_GLYPH[trump]}) are still out — held by the defenders?`,
      answer,
      explanation: `Of 13 ${SUIT_NAME[trump]}: you hold ${youNow}, dummy ${dummyNow}, ${playedTotal} have been played — ${answer} trumps sit with East–West.`,
    };
  }

  if (type === "suit_count") {
    // A defender + suit where they were dealt something and at least one card of
    // the suit is on the table (so it is a tracking question, not a giveaway).
    const options: Array<{ seat: Seat; suit: Suit; started: number; playedInSuit: number }> = [];
    for (const seat of ["E", "W"] as Seat[]) {
      for (const suit of SUITS) {
        const started = countSuit(deal.hands[seat], suit);
        const playedInSuit = playedUpTo.filter((p) => p.card.suit === suit).length;
        if (started >= 1 && playedInSuit >= 1) options.push({ seat, suit, started, playedInSuit });
      }
    }
    const pick = shuffle(options, rand).sort((a, b) => b.playedInSuit - a.playedInSuit)[0]
      ?? { seat: "E" as Seat, suit: SUITS[0], started: countSuit(deal.hands.E, SUITS[0]), playedInSuit: 0 };
    const playedBySeat = playedUpTo.filter((p) => p.seat === pick.seat && p.card.suit === pick.suit).length;
    const answer = pick.started - playedBySeat;
    return {
      ...base,
      prompt: `How many ${suitWord(pick.suit)} does ${SEAT_NAME[pick.seat]} hold now?`,
      answer,
      explanation: `${SEAT_NAME[pick.seat]} was dealt ${pick.started} ${SUIT_NAME[pick.suit]}; ${playedBySeat} played so far — ${answer} left.`,
    };
  }

  if (type === "suit_unseen") {
    // Not the trump suit — that's the trumps_out question.
    const pool = trump ? SUITS.filter((s) => s !== trump) : [...SUITS];
    const suit = shuffle([...pool], rand)[0];
    const youNow = countSuit(holdingAfter(deal, tricks, t, "S"), suit);
    const dummyNow = countSuit(holdingAfter(deal, tricks, t, "N"), suit);
    const playedTotal = playedUpTo.filter((p) => p.card.suit === suit).length;
    const answer = 13 - youNow - dummyNow - playedTotal;
    return {
      ...base,
      prompt: `How many ${SUIT_NAME[suit]} are still out — held by the defenders?`,
      answer,
      explanation: `Of 13 ${SUIT_NAME[suit]}: you hold ${youNow}, dummy ${dummyNow}, ${playedTotal} have been played — ${answer} sit with East–West.`,
    };
  }

  if (type === "tricks_won") {
    const answer = nsTricks(tricks, t);
    return {
      ...base,
      prompt: `How many of the first ${t} tricks has your side (North–South) won?`,
      answer,
      explanation: `${answer} of the first ${t} tricks went to North–South.`,
    };
  }

  // total_tricks
  const answer = nsTricks(tricks, 13);
  return {
    ...base,
    prompt: `With best play by everyone from here, how many tricks will your side take in all?`,
    answer,
    explanation: `North–South take ${answer} tricks in total on best play (${nsTricks(tricks, t)} already in).`,
  };
}

/** Freeze points spread across the play, and a question type for each. */
function planQuestions(deal: Deal, tricks: Trick[], rand: () => number, freezeSchedule: number[]): Question[] {
  const freezes = freezeSchedule.slice(0, QUESTION_COUNT);
  const trumps = deal.contract.strain !== "NT";
  // Early freezes: track/count suits. Later: count tricks, then totals.
  // A trump contract earns one dedicated "trumps still out" question.
  const early = shuffle<QType>([trumps ? "trumps_out" : "suit_count", "suit_unseen", "suit_count", "suit_unseen"], rand);
  const late = shuffle<QType>(["tricks_won", "suit_count", "total_tricks", "total_tricks"], rand);
  const plan = [...early, ...late];

  const out: Question[] = [];
  for (let i = 0; i < freezes.length; i++) {
    const t = freezes[i];
    let type = plan[i];
    if (type === "total_tricks" && t < 8) type = "tricks_won";
    if (type === "tricks_won" && t < 2) type = "suit_unseen";
    // Don't ask "tricks won" when one side has swept — the answer is just t or 0.
    if (type === "tricks_won") {
      const ns = nsTricks(tricks, t);
      if (ns === 0 || ns === t) type = "suit_unseen";
    }
    // Avoid two identical total_tricks prompts back to back.
    if (type === "total_tricks" && out[i - 1]?.type === "total_tricks") type = "tricks_won";
    if (type === "tricks_won") {
      const ns = nsTricks(tricks, t);
      if (ns === 0 || ns === t) type = "suit_count";
    }
    // Reroll a couple of times if the prompt exactly repeats an earlier one
    // (suit_count / suit_unseen can land on the same suit twice).
    let q = buildQuestion(deal, tricks, t, type, i, rand);
    for (let tryN = 0; tryN < 3 && out.some((p) => p.prompt === q.prompt); tryN++) {
      q = buildQuestion(deal, tricks, t, type, i, rand);
    }
    out.push(q);
  }
  return out;
}

// ---- public projection --------------------------------------------------------

export interface CountingBoard {
  contract: string;
  trickNumber: number;
  yourHand: Card[];
  dummy: Card[];
  /** review mode: every quitted trick. memory mode: only the new segment to animate. */
  tricks: Trick[];
}
/** Memory mode only: the table state at the moment the segment begins, so the
 *  client can play the segment's cards forward on a real board. */
export interface CountingSegmentStart {
  yourHand: Card[];
  dummy: Card[];
  remainingE: number;
  remainingW: number;
  nsWon: number;
  ewWon: number;
}
export interface CountingPublic {
  id: string;
  status: "in_progress" | "complete";
  mode: CountingMode;
  score: number;
  total: number;
  answered: number;
  current: null | { index: number; type: QType; prompt: string; segmentFromTrickNo: number; board: CountingBoard; start: CountingSegmentStart | null };
  history: Array<{ index: number; type: QType; prompt: string; yourValue: number; correct: boolean; correctAnswer: number; explanation: string }>;
  byType: Array<{ type: QType; label: string; correct: number; asked: number }>;
}

const TYPE_LABEL: Record<QType, string> = {
  suit_count: "Track a defender's suit",
  suit_unseen: "Count a suit still out",
  trumps_out: "Count the trumps out",
  tricks_won: "Count tricks won",
  total_tricks: "Count your total tricks",
};

const contractLabel = (deal: Deal): string =>
  `${deal.contract.level}${deal.contract.strain === "NT" ? "NT" : SUIT_GLYPH[deal.contract.strain]} by ${SEAT_NAME[deal.contract.declarer]}`;

function boardFor(deal: Deal, tricks: Trick[], t: number, mode: CountingMode, segmentStart: number): CountingBoard {
  return {
    contract: contractLabel(deal),
    trickNumber: t + 1,
    yourHand: holdingAfter(deal, tricks, t, "S"),
    dummy: holdingAfter(deal, tricks, t, "N"),
    tricks: mode === "memory" ? tricks.slice(segmentStart, t) : tricks.slice(0, t),
  };
}

type Row = {
  id: string; status: string; mode: string; score: number; total: number;
  deal: unknown; playLog: unknown; questions: unknown; responses: unknown;
};

function toPublic(row: Row): CountingPublic {
  const deal = row.deal as Deal;
  const tricks = row.playLog as Trick[];
  const questions = row.questions as Question[];
  const responses = row.responses as Response[];
  const mode: CountingMode = row.mode === "memory" ? "memory" : "review";
  const answeredIdx = new Set(responses.map((r) => r.index));
  const next = questions.find((q) => !answeredIdx.has(q.index)) ?? null;
  // In memory mode the animation shows only the tricks since the previous
  // question's freeze — the learner is holding the earlier count in their head.
  const segmentStart = next ? (questions[next.index - 1]?.freezeAfterTrick ?? 0) : 0;
  const playedBefore = flat(tricks.slice(0, segmentStart));
  const segStart: CountingSegmentStart | null = mode === "memory" && next ? {
    yourHand: holdingAfter(deal, tricks, segmentStart, "S"),
    dummy: holdingAfter(deal, tricks, segmentStart, "N"),
    remainingE: 13 - playedBefore.filter((p) => p.seat === "E").length,
    remainingW: 13 - playedBefore.filter((p) => p.seat === "W").length,
    nsWon: nsTricks(tricks, segmentStart),
    ewWon: segmentStart - nsTricks(tricks, segmentStart),
  } : null;

  const history = responses
    .slice()
    .sort((a, b) => a.index - b.index)
    .map((r) => {
      const q = questions[r.index];
      return { index: r.index, type: q.type, prompt: q.prompt, yourValue: r.value, correct: r.correct, correctAnswer: q.answer, explanation: q.explanation };
    });

  const byType = (Object.keys(TYPE_LABEL) as QType[])
    .map((type) => ({
      type,
      label: TYPE_LABEL[type],
      asked: questions.filter((q) => q.type === type).length,
      correct: responses.filter((r) => r.correct && questions[r.index].type === type).length,
    }))
    .filter((b) => b.asked > 0);

  return {
    id: row.id,
    status: row.status === "complete" ? "complete" : "in_progress",
    mode,
    score: row.score,
    total: row.total,
    answered: responses.length,
    current: row.status === "complete" || !next ? null : {
      index: next.index,
      type: next.type,
      prompt: next.prompt,
      segmentFromTrickNo: segmentStart + 1,
      board: boardFor(deal, tricks, next.freezeAfterTrick, mode, segmentStart),
      start: segStart,
    },
    history,
    byType,
  };
}

// ---- API --------------------------------------------------------------------

export async function startCountingSession(learnerId: string, mode: CountingMode = "review"): Promise<CountingPublic> {
  const limit = countingTrainerLimiter.check(learnerId);
  if (!limit.allowed) throw new HttpError(429, `Too many counting drills. Try again in ${limit.retryAfterSeconds} seconds.`);

  const active = await prisma.countingSession.findFirst({
    where: { learnerId, status: "in_progress" },
    orderBy: { createdAt: "desc" },
  });
  if (active) return toPublic(active);

  const rand = seededRandom((Date.now() ^ (Math.random() * 0xffffffff)) >>> 0);
  const deal = randomDeal(rand);
  const tricks = await playOut(deal);
  const freezeSchedule = mode === "memory" ? MEMORY_FREEZES[await memoryLevel(learnerId)] : REVIEW_FREEZES;
  const questions = planQuestions(deal, tricks, rand, freezeSchedule);

  const row = await prisma.countingSession.create({
    data: {
      learnerId,
      mode,
      deal: deal as unknown as Prisma.InputJsonValue,
      playLog: tricks as unknown as Prisma.InputJsonValue,
      questions: questions as unknown as Prisma.InputJsonValue,
      total: questions.length,
    },
  });
  return toPublic(row);
}

export async function getCountingSession(learnerId: string, id: string): Promise<CountingPublic> {
  const row = await prisma.countingSession.findFirst({ where: { id, learnerId } });
  if (!row) throw new HttpError(404, "Counting session not found");
  return toPublic(row);
}

export async function answerCountingQuestion(learnerId: string, id: string, value: number): Promise<CountingPublic> {
  const limit = countingTrainerLimiter.check(learnerId);
  if (!limit.allowed) throw new HttpError(429, `Too many answers. Try again in ${limit.retryAfterSeconds} seconds.`);
  if (!Number.isInteger(value) || value < 0 || value > 13) throw new HttpError(400, "Answer must be a whole number from 0 to 13");

  const row = await prisma.countingSession.findFirst({ where: { id, learnerId } });
  if (!row) throw new HttpError(404, "Counting session not found");
  if (row.status !== "in_progress") throw new HttpError(409, "This counting drill is already complete");

  const questions = row.questions as unknown as Question[];
  const responses = row.responses as unknown as Response[];
  const answeredIdx = new Set(responses.map((r) => r.index));
  const next = questions.find((q) => !answeredIdx.has(q.index));
  if (!next) throw new HttpError(409, "Nothing left to answer");

  const correct = value === next.answer;
  const nextResponses = [...responses, { index: next.index, value, correct }];
  const done = nextResponses.length >= questions.length;

  const updated = await prisma.countingSession.update({
    where: { id: row.id },
    data: {
      responses: nextResponses as unknown as Prisma.InputJsonValue,
      score: nextResponses.filter((r) => r.correct).length,
      status: done ? "complete" : "in_progress",
      completedAt: done ? new Date() : null,
    },
  });
  return toPublic(updated);
}

// ---- landing + streak ------------------------------------------------------

export interface CountingLanding {
  streak: number;
  todayCount: number;
  bestScore: number | null;
  active: string | null;
  recent: Array<{ id: string; mode: CountingMode; score: number; total: number; completedAt: string }>;
}

const dayKey = (d: Date): string => d.toISOString().slice(0, 10);

export async function getCountingLanding(learnerId: string): Promise<CountingLanding> {
  const [active, sessions] = await Promise.all([
    prisma.countingSession.findFirst({ where: { learnerId, status: "in_progress" }, orderBy: { createdAt: "desc" }, select: { id: true } }),
    prisma.countingSession.findMany({
      where: { learnerId, status: "complete" },
      orderBy: { completedAt: "desc" },
      select: { id: true, mode: true, score: true, total: true, completedAt: true },
      take: 60,
    }),
  ]);

  const days = new Set(sessions.map((s) => dayKey(s.completedAt ?? new Date(0))));
  let streak = 0;
  const cursor = new Date();
  // Count today only if there's a session today; otherwise start from yesterday.
  if (!days.has(dayKey(cursor))) cursor.setUTCDate(cursor.getUTCDate() - 1);
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setUTCDate(cursor.getUTCDate() - 1);
  }

  const today = dayKey(new Date());
  return {
    streak,
    todayCount: sessions.filter((s) => dayKey(s.completedAt ?? new Date(0)) === today).length,
    bestScore: sessions.length ? Math.max(...sessions.map((s) => s.score)) : null,
    active: active?.id ?? null,
    recent: sessions.slice(0, 8).map((s) => ({ id: s.id, mode: (s.mode === "memory" ? "memory" : "review") as CountingMode, score: s.score, total: s.total, completedAt: (s.completedAt ?? new Date()).toISOString() })),
  };
}
