import "server-only";

import { prisma } from "../db";
import { HttpError } from "../http";
import { weaknessProfileLimiter } from "../rateLimit";
import { getDealAnalysis } from "../learnerQuiz/service";
import { getPracticeDealAnalysis } from "../practice/cardPlayPractice";
import type { DealAnalysis, TrickPlayAnalysis } from "../bridge/analysis";
import { MISTAKE_THEMES, isKnownTheme } from "../bridge/mistakeThemes";
import { skeletonsForTheme, decisionPhrase, generateRatedDeal } from "../bridge/dealGen";
import { biddingItemByVersion } from "../bidding/items";
import { REVIEWED_CONCEPTS } from "../content/foundations";

// The double-dummy improvement engine, v1. Aggregates every card-play
// mistake a learner has made — across their completed placement deals, the
// solo defence trainer and their assigned practice deals — into a weakness
// profile: which mistake themes, how many tricks they have bled, and where
// to work next, alongside the same view of their bidding reviews. The
// proprietary asset here is the growing per-decision error corpus
// (analysis.ts + mistakeThemes.ts); this module is the read model over it.

// A profile build may have to run a real double-dummy solve for each
// completed deal that has not been analysed yet. Bound the work per
// request per source and report the rest as pending so a heavy history
// never blocks the page.
const ANALYSIS_BUDGET_PER_SOURCE = 6;
const MAX_ROWS_SCANNED = 40;
const MAX_BIDDING_ATTEMPTS_SCANNED = 400;

export interface WeaknessTheme {
  slug: string;
  label: string;
  coaching: string;
  pillar: "declarer" | "defence";
  occurrences: number;
  tricksBled: number;
  dealsAffected: number;
  lastSeen: string;
  /** How this one weakness is trending, deal by deal, not the whole game. */
  progress: {
    /** Tricks bled to this theme in each of the last ≤12 analysed deals, oldest → newest. */
    series: number[];
    firstSeen: string;
    direction: "improving" | "holding" | "slipping" | "too_new";
  };
}

export interface WeaknessDrill {
  theme: string;
  label: string;
  coaching: string;
  source: "placement" | "defence" | "practice";
  /** Deal this instance came from, and where it went wrong. */
  trickNumber: number;
  tricksLost: number;
  cardPlayed: string;
  betterCards: string;
  /** Deep link to replay it: the history replay (placement), the deal replay (practice), or the trainer (defence). */
  href: string;
  actionLabel: string;
}

export interface WeaknessProfile {
  generatedAt: string;
  cardPlay: {
    dealsAnalysed: number;
    dealsPending: number;
    bySource: { placement: number; defence: number; practice: number };
    totalMistakes: number;
    totalTricksBled: number;
    untaggedMistakes: number;
    themes: WeaknessTheme[];
  };
  drills: WeaknessDrill[];
  /**
   * A fresh, difficulty-matched hand built by the deal-generation engine for the
   * learner's costliest weakness that a skeleton covers — "drill this weakness"
   * on a hand they have never seen, distinct from the replay-the-mistake drills
   * above. Null when no skeleton matches a current weakness.
   */
  generatedDrill: {
    theme: string;
    label: string;
    skeletonVersionId: string;
    seed: number;
    title: string;
    learnerSeat: "N" | "E" | "S" | "W";
    contract: string;
    practising: string;
    difficulty: { score: number; band: string; factors: string[] };
    band: { min: number; max: number };
    parMargin: number;
    onTarget: boolean;
  } | null;
  trend: {
    /** Oldest → newest, up to the last 10 analysed deals. */
    recent: Array<{ tricksBled: number; mistakes: number; source: "placement" | "defence" | "practice" }>;
    direction: "improving" | "holding" | "slipping" | "not_enough_data";
  };
  bidding: {
    attempts: number;
    reviews: number;
    byConcept: Array<{ conceptVersionId: string; title: string; attempts: number; reviews: number }>;
  };
  focus: Array<{
    kind: "card_play_theme" | "bidding_concept";
    title: string;
    detail: string;
    href: string;
    conceptVersionId?: string;
  }>;
  /** Drills the learner's instructor sent from the cockpit, newest first. */
  coachDrills: Array<{ assignmentId: string; title: string; coachNote: string | null; status: string }>;
}

const conceptTitle = (versionId: string): string =>
  REVIEWED_CONCEPTS.find((concept) => concept.versionId === versionId)?.title ?? versionId;

/** One completed deal's contribution to the profile: only the learner's own suboptimal plays. */
interface DealMistakes {
  dealId: string;
  source: "placement" | "defence" | "practice";
  completedAt: Date;
  mistakes: TrickPlayAnalysis[];
}

interface WorstInstance {
  source: "placement" | "defence" | "practice";
  dealId: string;
  trickNumber: number;
  tricksLost: number;
  cardPlayed: string;
  betterCards: string;
}
type ThemeAgg = Map<string, { occurrences: number; tricksBled: number; deals: Set<string>; lastSeen: Date; worst: WorstInstance }>;

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK_LABEL: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const cardLabel = (c: { suit: string; rank: number }) => `${SUIT_SYMBOL[c.suit]}${RANK_LABEL[c.rank] ?? c.rank}`;

function fold(deal: DealMistakes, agg: ThemeAgg, counters: { totalMistakes: number; totalTricksBled: number; untaggedMistakes: number }) {
  for (const play of deal.mistakes) {
    counters.totalMistakes += 1;
    counters.totalTricksBled += play.tricksLost;
    const slugs = (play.themes ?? []).filter(isKnownTheme);
    if (slugs.length === 0) {
      counters.untaggedMistakes += 1;
      continue;
    }
    const instance: WorstInstance = {
      source: deal.source,
      dealId: deal.dealId,
      trickNumber: play.trickNumber,
      tricksLost: play.tricksLost,
      cardPlayed: cardLabel(play.cardPlayed),
      betterCards: play.betterCards.map(cardLabel).join(" / "),
    };
    for (const slug of slugs) {
      const entry = agg.get(slug) ?? { occurrences: 0, tricksBled: 0, deals: new Set<string>(), lastSeen: deal.completedAt, worst: instance };
      entry.occurrences += 1;
      entry.tricksBled += play.tricksLost;
      entry.deals.add(deal.dealId);
      if (deal.completedAt > entry.lastSeen) entry.lastSeen = deal.completedAt;
      if (play.tricksLost > entry.worst.tricksLost) entry.worst = instance;
      agg.set(slug, entry);
    }
  }
}

export async function getWeaknessProfile(learnerId: string): Promise<WeaknessProfile> {
  const limit = weaknessProfileLimiter.check(learnerId);
  if (!limit.allowed) throw new HttpError(429, `Too many profile refreshes. Try again in ${limit.retryAfterSeconds} seconds.`);

  const [placements, defenceAttempts, practiceAssignments, biddingAttempts] = await Promise.all([
    prisma.placementAssessment.findMany({
      where: { userId: learnerId, status: "completed" },
      orderBy: { completedAt: "desc" },
      select: { id: true, dealAnalysis: true, completedAt: true },
      take: MAX_ROWS_SCANNED,
    }),
    prisma.defenceAttempt.findMany({
      where: { learnerId, status: "complete" },
      orderBy: { completedAt: "desc" },
      select: { id: true, postMortem: true, completedAt: true },
      take: MAX_ROWS_SCANNED,
    }),
    prisma.cardPlayPracticeAssignment.findMany({
      where: { learnerId, status: "completed" },
      orderBy: { completedAt: "desc" },
      select: { id: true, dealAnalysis: true, completedAt: true },
      take: MAX_ROWS_SCANNED,
    }),
    prisma.biddingAttempt.findMany({
      where: { learnerId },
      orderBy: { createdAt: "desc" },
      select: { itemVersionId: true, result: true },
      take: MAX_BIDDING_ATTEMPTS_SCANNED,
    }),
  ]);

  const deals: DealMistakes[] = [];
  const bySource = { placement: 0, defence: 0, practice: 0 };
  let dealsPending = 0;

  // --- placement: declarer + dummy plays, lazily solved & cached on the row ---
  let budget = ANALYSIS_BUDGET_PER_SOURCE;
  for (const row of placements) {
    if (!row.completedAt) continue;
    let analysis: DealAnalysis | null = row.dealAnalysis ? (row.dealAnalysis as unknown as DealAnalysis) : null;
    if (!analysis && budget > 0) {
      budget -= 1;
      analysis = await getDealAnalysis(learnerId, row.id);
    }
    if (!analysis) { dealsPending += 1; continue; }
    bySource.placement += 1;
    deals.push({ dealId: row.id, source: "placement", completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && (p.seat === "N" || p.seat === "S")) });
  }

  // --- defence trainer: the learner's West seat, already solved on completion ---
  for (const row of defenceAttempts) {
    if (!row.completedAt || !row.postMortem) continue;
    const analysis = row.postMortem as unknown as DealAnalysis;
    bySource.defence += 1;
    deals.push({ dealId: row.id, source: "defence", completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && p.seat === "W") });
  }

  // --- practice deals: the learner's N/S seats, lazily solved & cached on the row ---
  budget = ANALYSIS_BUDGET_PER_SOURCE;
  for (const row of practiceAssignments) {
    if (!row.completedAt) continue;
    let analysis: DealAnalysis | null = row.dealAnalysis ? (row.dealAnalysis as unknown as DealAnalysis) : null;
    if (!analysis && budget > 0) {
      budget -= 1;
      analysis = await getPracticeDealAnalysis(learnerId, row.id);
    }
    if (!analysis) { dealsPending += 1; continue; }
    bySource.practice += 1;
    deals.push({ dealId: row.id, source: "practice", completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && (p.seat === "N" || p.seat === "S")) });
  }

  const agg: ThemeAgg = new Map();
  const counters = { totalMistakes: 0, totalTricksBled: 0, untaggedMistakes: 0 };
  for (const deal of deals) fold(deal, agg, counters);

  // --- trend: tricks bled per deal over time ---
  const chronological = [...deals].sort((a, b) => a.completedAt.getTime() - b.completedAt.getTime());
  const recent = chronological.slice(-10).map((d) => ({
    tricksBled: d.mistakes.reduce((s, p) => s + p.tricksLost, 0),
    mistakes: d.mistakes.length,
    source: d.source,
  }));
  let direction: WeaknessProfile["trend"]["direction"] = "not_enough_data";
  if (recent.length >= 4) {
    const half = Math.floor(recent.length / 2);
    const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
    const early = mean(recent.slice(0, half).map((r) => r.tricksBled));
    const late = mean(recent.slice(-half).map((r) => r.tricksBled));
    direction = late < early - 0.5 ? "improving" : late > early + 0.5 ? "slipping" : "holding";
  }

  const sortedAgg = [...agg.entries()].sort((a, b) => b[1].tricksBled - a[1].tricksBled || b[1].occurrences - a[1].occurrences);

  // Per-theme trend: this one weakness's tricks bled, deal by deal from the
  // first time it showed up. A theme only seen in old deals reads "improving";
  // one with too little history since firstSeen reads "too_new".
  const themeTricksInDeal = (d: DealMistakes, slug: string): number =>
    d.mistakes.filter((p) => (p.themes ?? []).includes(slug)).reduce((s, p) => s + p.tricksLost, 0);
  const themeProgress = (slug: string): WeaknessTheme["progress"] => {
    const firstIdx = chronological.findIndex((d) => themeTricksInDeal(d, slug) > 0);
    const firstSeen = (firstIdx >= 0 ? chronological[firstIdx] : chronological[chronological.length - 1]).completedAt;
    const series = chronological.slice(-12).map((d) => themeTricksInDeal(d, slug));
    const history = firstIdx >= 0 ? chronological.slice(firstIdx).map((d) => themeTricksInDeal(d, slug)) : [];
    let direction: WeaknessTheme["progress"]["direction"] = "too_new";
    if (history.length >= 4) {
      const half = Math.floor(history.length / 2);
      const mean = (xs: number[]) => xs.reduce((s, x) => s + x, 0) / xs.length;
      const early = mean(history.slice(0, half));
      const late = mean(history.slice(-half));
      direction = late < early - 0.25 ? "improving" : late > early + 0.25 ? "slipping" : "holding";
    }
    return { series, firstSeen: firstSeen.toISOString(), direction };
  };

  const themes: WeaknessTheme[] = sortedAgg.map(([slug, e]) => ({
    slug,
    label: MISTAKE_THEMES[slug].label,
    coaching: MISTAKE_THEMES[slug].coaching,
    pillar: MISTAKE_THEMES[slug].pillar,
    occurrences: e.occurrences,
    tricksBled: e.tricksBled,
    dealsAffected: e.deals.size,
    lastSeen: e.lastSeen.toISOString(),
    progress: themeProgress(slug),
  }));

  // --- generative drills: replay the exact position each top mistake came from ---
  const drillHref: Record<WorstInstance["source"], (id: string) => { href: string; actionLabel: string }> = {
    placement: (id) => ({ href: `/learner-quiz/history/${id}`, actionLabel: "Rewind & retry this deal" }),
    practice: (id) => ({ href: `/practice/${id}`, actionLabel: "Replay this practice deal" }),
    defence: () => ({ href: "/defence", actionLabel: "Defend a deal like this" }),
  };
  const drills: WeaknessDrill[] = sortedAgg.slice(0, 3).map(([slug, e]) => {
    const link = drillHref[e.worst.source](e.worst.dealId);
    return {
      theme: slug,
      label: MISTAKE_THEMES[slug].label,
      coaching: MISTAKE_THEMES[slug].coaching,
      source: e.worst.source,
      trickNumber: e.worst.trickNumber,
      tricksLost: e.worst.tricksLost,
      cardPlayed: e.worst.cardPlayed,
      betterCards: e.worst.betterCards,
      ...link,
    };
  });

  // --- generated drill: a fresh hand for the costliest weakness a skeleton covers ---
  let generatedDrill: WeaknessProfile["generatedDrill"] = null;
  const drillTarget = themes.find((t) => skeletonsForTheme(t.slug).length > 0);
  if (drillTarget) {
    const skeleton = skeletonsForTheme(drillTarget.slug)[0];
    const perDeal = drillTarget.dealsAffected > 0 ? drillTarget.tricksBled / drillTarget.dealsAffected : 1;
    const band = perDeal <= 1 ? { min: 2, max: 3 } : perDeal <= 2 ? { min: 3, max: 4 } : { min: 4, max: 5 };
    // Deterministic per learner + theme, so a refresh shows the same hand until the weakness shifts.
    let h = 2166136261;
    for (const ch of `${learnerId}:${drillTarget.slug}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const seed = (h >>> 0) % 100000;
    try {
      const rated = await generateRatedDeal(skeleton, seed, { targetScore: band, maxSeeds: 12 });
      const { strain, declarer, level } = rated.deal.contract;
      generatedDrill = {
        theme: drillTarget.slug,
        label: drillTarget.label,
        skeletonVersionId: skeleton.versionId,
        seed: rated.seed,
        title: skeleton.title,
        learnerSeat: skeleton.learnerSeat,
        contract: `${level}${strain} by ${declarer}`,
        practising: decisionPhrase(skeleton),
        difficulty: rated.difficulty,
        band,
        parMargin: rated.verification.parMargin,
        onTarget: rated.onTarget,
      };
    } catch {
      generatedDrill = null; // a skeleton that cannot generate is never fatal to the profile
    }
  }

  // --- bidding: review rate by reviewed concept ---
  const biddingByConcept = new Map<string, { attempts: number; reviews: number }>();
  for (const attempt of biddingAttempts) {
    const conceptVersionId = biddingItemByVersion(attempt.itemVersionId)?.conceptVersionId;
    if (!conceptVersionId) continue;
    const entry = biddingByConcept.get(conceptVersionId) ?? { attempts: 0, reviews: 0 };
    entry.attempts += 1;
    if (attempt.result === "review") entry.reviews += 1;
    biddingByConcept.set(conceptVersionId, entry);
  }
  const byConcept = [...biddingByConcept.entries()]
    .map(([conceptVersionId, e]) => ({ conceptVersionId, title: conceptTitle(conceptVersionId), attempts: e.attempts, reviews: e.reviews }))
    .sort((a, b) => b.reviews - a.reviews || b.attempts - a.attempts);

  // --- focus: the two costliest card-play themes + the weakest bidding concept ---
  const focus: WeaknessProfile["focus"] = [];
  for (const theme of themes.slice(0, 2)) {
    if (theme.tricksBled === 0) break;
    focus.push({
      kind: "card_play_theme",
      title: theme.label,
      detail: `${theme.coaching} (${theme.tricksBled} trick${theme.tricksBled === 1 ? "" : "s"} bled across ${theme.dealsAffected} deal${theme.dealsAffected === 1 ? "" : "s"})`,
      href: theme.pillar === "defence" ? "/defence" : "/learner-quiz",
    });
  }
  const weakestConcept = byConcept.find((concept) => concept.reviews > 0);
  if (weakestConcept) {
    focus.push({
      kind: "bidding_concept",
      title: `Bidding — ${weakestConcept.title}`,
      detail: `${weakestConcept.reviews} of ${weakestConcept.attempts} decisions flagged for review. A short system-labelled set would help.`,
      href: "/bidding-practice",
      conceptVersionId: weakestConcept.conceptVersionId,
    });
  }

  const coachDrillRows = await prisma.cardPlayPracticeAssignment.findMany({
    where: { learnerId, origin: "coach_drill" },
    orderBy: { assignedAt: "desc" },
    take: 10,
    select: { id: true, title: true, coachNote: true, status: true },
  });

  return {
    generatedAt: new Date().toISOString(),
    cardPlay: {
      dealsAnalysed: deals.length,
      dealsPending,
      bySource,
      totalMistakes: counters.totalMistakes,
      totalTricksBled: counters.totalTricksBled,
      untaggedMistakes: counters.untaggedMistakes,
      themes,
    },
    drills,
    generatedDrill,
    trend: { recent, direction },
    bidding: {
      attempts: biddingAttempts.length,
      reviews: biddingAttempts.filter((a) => a.result === "review").length,
      byConcept,
    },
    focus,
    coachDrills: coachDrillRows.map((r) => ({ assignmentId: r.id, title: r.title, coachNote: r.coachNote, status: r.status })),
  };
}
