import "server-only";

import { prisma } from "../db";
import { HttpError } from "../http";
import { weaknessProfileLimiter } from "../rateLimit";
import { getDealAnalysis } from "../learnerQuiz/service";
import type { DealAnalysis } from "../bridge/analysis";
import { MISTAKE_THEMES, isKnownTheme } from "../bridge/mistakeThemes";
import { biddingItemByVersion } from "../bidding/items";
import { REVIEWED_CONCEPTS } from "../content/foundations";

// The double-dummy improvement engine, v1. Aggregates every card-play
// mistake a learner has made across their completed placement deals into a
// weakness profile — which mistake themes, how many tricks they have bled,
// and where to work next — alongside the same view of their bidding
// reviews. The proprietary asset here is the growing per-decision error
// corpus (analysis.ts + mistakeThemes.ts); this module is the read model
// over it.

// A profile build may have to run a real double-dummy solve for each
// completed placement that has not been analysed yet (the deal-result
// screen only analyses one on demand). Bound the work per request and
// report the rest as pending so a heavy history never blocks the page.
const ANALYSIS_BUDGET_PER_CALL = 8;
const MAX_PLACEMENTS_SCANNED = 40;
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

export async function getWeaknessProfile(learnerId: string): Promise<WeaknessProfile> {
  const limit = weaknessProfileLimiter.check(learnerId);
  if (!limit.allowed) throw new HttpError(429, `Too many profile refreshes. Try again in ${limit.retryAfterSeconds} seconds.`);

  const [placements, biddingAttempts] = await Promise.all([
    prisma.placementAssessment.findMany({
      where: { userId: learnerId, status: "completed" },
      orderBy: { completedAt: "desc" },
      select: { id: true, dealAnalysis: true, completedAt: true },
      take: MAX_PLACEMENTS_SCANNED,
    }),
    prisma.biddingAttempt.findMany({
      where: { learnerId },
      orderBy: { createdAt: "desc" },
      select: { itemVersionId: true, result: true },
      take: MAX_BIDDING_ATTEMPTS_SCANNED,
    }),
  ]);

  // --- card play: gather (and lazily cache) the per-deal analyses ---
  const analyses: Array<{ id: string; analysis: DealAnalysis; completedAt: Date }> = [];
  let dealsPending = 0;
  let budget = ANALYSIS_BUDGET_PER_CALL;
  for (const row of placements) {
    if (!row.completedAt) continue;
    if (row.dealAnalysis) {
      analyses.push({ id: row.id, analysis: row.dealAnalysis as unknown as DealAnalysis, completedAt: row.completedAt });
    } else if (budget > 0) {
      budget -= 1;
      analyses.push({ id: row.id, analysis: await getDealAnalysis(learnerId, row.id), completedAt: row.completedAt });
    } else {
      dealsPending += 1;
    }
  }

  const agg = new Map<string, { occurrences: number; tricksBled: number; deals: Set<string>; lastSeen: Date }>();
  let totalMistakes = 0;
  let totalTricksBled = 0;
  let untaggedMistakes = 0;
  for (const { id, analysis, completedAt } of analyses) {
    for (const play of analysis.plays) {
      if (play.wasOptimal) continue;
      totalMistakes += 1;
      totalTricksBled += play.tricksLost;
      const slugs = (play.themes ?? []).filter(isKnownTheme);
      if (slugs.length === 0) {
        untaggedMistakes += 1;
        continue;
      }
      for (const slug of slugs) {
        const entry = agg.get(slug) ?? { occurrences: 0, tricksBled: 0, deals: new Set<string>(), lastSeen: completedAt };
        entry.occurrences += 1;
        entry.tricksBled += play.tricksLost;
        entry.deals.add(id);
        if (completedAt > entry.lastSeen) entry.lastSeen = completedAt;
        agg.set(slug, entry);
      }
    }
  }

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
      dealsAnalysed: analyses.length,
      dealsPending,
      totalMistakes,
      totalTricksBled,
      untaggedMistakes,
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
