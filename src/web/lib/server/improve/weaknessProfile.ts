import "server-only";

import { prisma } from "../db";
import { HttpError } from "../http";
import { weaknessProfileLimiter } from "../rateLimit";
import { getDealAnalysis } from "../learnerQuiz/service";
import { getPracticeDealAnalysis } from "../practice/cardPlayPractice";
import type { DealAnalysis, TrickPlayAnalysis } from "../bridge/analysis";
import { MISTAKE_THEMES, isKnownTheme } from "../bridge/mistakeThemes";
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
}

const conceptTitle = (versionId: string): string =>
  REVIEWED_CONCEPTS.find((concept) => concept.versionId === versionId)?.title ?? versionId;

/** One completed deal's contribution to the profile: only the learner's own suboptimal plays. */
interface DealMistakes {
  dealId: string;
  completedAt: Date;
  mistakes: TrickPlayAnalysis[];
}

type ThemeAgg = Map<string, { occurrences: number; tricksBled: number; deals: Set<string>; lastSeen: Date }>;

function fold(deal: DealMistakes, agg: ThemeAgg, counters: { totalMistakes: number; totalTricksBled: number; untaggedMistakes: number }) {
  for (const play of deal.mistakes) {
    counters.totalMistakes += 1;
    counters.totalTricksBled += play.tricksLost;
    const slugs = (play.themes ?? []).filter(isKnownTheme);
    if (slugs.length === 0) {
      counters.untaggedMistakes += 1;
      continue;
    }
    for (const slug of slugs) {
      const entry = agg.get(slug) ?? { occurrences: 0, tricksBled: 0, deals: new Set<string>(), lastSeen: deal.completedAt };
      entry.occurrences += 1;
      entry.tricksBled += play.tricksLost;
      entry.deals.add(deal.dealId);
      if (deal.completedAt > entry.lastSeen) entry.lastSeen = deal.completedAt;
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
    deals.push({ dealId: row.id, completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && (p.seat === "N" || p.seat === "S")) });
  }

  // --- defence trainer: the learner's West seat, already solved on completion ---
  for (const row of defenceAttempts) {
    if (!row.completedAt || !row.postMortem) continue;
    const analysis = row.postMortem as unknown as DealAnalysis;
    bySource.defence += 1;
    deals.push({ dealId: row.id, completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && p.seat === "W") });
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
    deals.push({ dealId: row.id, completedAt: row.completedAt, mistakes: analysis.plays.filter((p) => !p.wasOptimal && (p.seat === "N" || p.seat === "S")) });
  }

  const agg: ThemeAgg = new Map();
  const counters = { totalMistakes: 0, totalTricksBled: 0, untaggedMistakes: 0 };
  for (const deal of deals) fold(deal, agg, counters);

  const themes: WeaknessTheme[] = [...agg.entries()]
    .map(([slug, e]) => ({
      slug,
      label: MISTAKE_THEMES[slug].label,
      coaching: MISTAKE_THEMES[slug].coaching,
      pillar: MISTAKE_THEMES[slug].pillar,
      occurrences: e.occurrences,
      tricksBled: e.tricksBled,
      dealsAffected: e.deals.size,
      lastSeen: e.lastSeen.toISOString(),
    }))
    .sort((a, b) => b.tricksBled - a.tricksBled || b.occurrences - a.occurrences);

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
    bidding: {
      attempts: biddingAttempts.length,
      reviews: biddingAttempts.filter((a) => a.result === "review").length,
      byConcept,
    },
    focus,
  };
}
