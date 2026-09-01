import "server-only";
import { prisma } from "../db";
import type { DealAnalysis } from "../bridge/analysis";

// A single honest skill number, and the transparent per-pillar breakdown behind
// it — built only from what the learner has actually done (placement + practice
// card play, the defence trainer, the counting trainer, bidding decisions).
// Not Elo (there is no opponent) — a performance index on a chess-like scale.

export type PillarKey = "card_play" | "defence" | "counting" | "bidding";

export interface RatingPillar {
  key: PillarKey;
  label: string;
  value: number;
  sampleSize: number;
  trend: "improving" | "holding" | "slipping" | "new";
  note: string;
}
export interface SkillRating {
  overall: number | null;
  band: string;
  pillars: RatingPillar[];
  basis: string;
}

const clamp = (n: number, lo = 700, hi = 1550) => Math.max(lo, Math.min(hi, Math.round(n)));
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);

function trendOf(series: number[]): RatingPillar["trend"] {
  if (series.length < 4) return "new";
  const half = Math.floor(series.length / 2);
  const early = mean(series.slice(0, half));
  const late = mean(series.slice(-half));
  return late > early + 0.05 ? "improving" : late < early - 0.05 ? "slipping" : "holding";
}

const bandFor = (r: number): string =>
  r < 900 ? "Finding your feet"
  : r < 1050 ? "Improver"
  : r < 1200 ? "Steady"
  : r < 1350 ? "Strong"
  : "Tournament-ready";

const PILLAR_LABEL: Record<PillarKey, string> = {
  card_play: "Declarer play",
  defence: "Defence",
  counting: "Counting",
  bidding: "Bidding",
};
const WEIGHT: Record<PillarKey, number> = { card_play: 0.4, defence: 0.25, counting: 0.15, bidding: 0.2 };

export async function getSkillRating(learnerId: string): Promise<SkillRating> {
  const [placements, practice, defence, counting, bidding] = await Promise.all([
    prisma.placementAssessment.findMany({ where: { userId: learnerId, status: "completed" }, select: { dealAnalysis: true, completedAt: true }, orderBy: { completedAt: "asc" }, take: 25 }),
    prisma.cardPlayPracticeAssignment.findMany({ where: { learnerId, status: "completed" }, select: { dealAnalysis: true, completedAt: true }, orderBy: { completedAt: "asc" }, take: 25 }),
    prisma.defenceAttempt.findMany({ where: { learnerId, status: "complete" }, select: { result: true, completedAt: true }, orderBy: { completedAt: "asc" }, take: 20 }),
    prisma.countingSession.findMany({ where: { learnerId, status: "complete" }, select: { score: true, total: true, completedAt: true }, orderBy: { completedAt: "asc" }, take: 20 }),
    prisma.biddingAttempt.findMany({ where: { learnerId }, select: { result: true, createdAt: true }, orderBy: { createdAt: "asc" }, take: 80 }),
  ]);

  const pillars: RatingPillar[] = [];

  // Declarer play — tricks bled per analysed deal.
  {
    const bled = [...placements, ...practice]
      .filter((r) => r.dealAnalysis)
      .map((r) => (r.dealAnalysis as unknown as DealAnalysis).totalTricksLost);
    if (bled.length) {
      const avg = mean(bled);
      const value = clamp(1000 + (0.6 - avg) * 200);
      pillars.push({
        key: "card_play", label: PILLAR_LABEL.card_play, value, sampleSize: bled.length,
        trend: trendOf(bled.map((b) => -b)),
        note: `${avg.toFixed(1)} trick${avg === 1 ? "" : "s"} bled per deal across your last ${bled.length}.`,
      });
    }
  }

  // Defence — how often you reach the par defence.
  {
    if (defence.length) {
      const hits = defence.map((d) => (d.result === "par" ? 1 : 0));
      const rate = mean(hits);
      pillars.push({
        key: "defence", label: PILLAR_LABEL.defence, value: clamp(1000 + (rate - 0.5) * 320), sampleSize: defence.length,
        trend: trendOf(hits),
        note: `Best defence found in ${hits.filter(Boolean).length} of ${defence.length} deals.`,
      });
    }
  }

  // Counting — average share of questions right.
  {
    if (counting.length) {
      const fracs = counting.map((c) => (c.total ? c.score / c.total : 0));
      const avg = mean(fracs);
      pillars.push({
        key: "counting", label: PILLAR_LABEL.counting, value: clamp(1000 + (avg - 0.6) * 420), sampleSize: counting.length,
        trend: trendOf(fracs),
        note: `${Math.round(avg * 100)}% of counting questions right across ${counting.length} drill${counting.length === 1 ? "" : "s"}.`,
      });
    }
  }

  // Bidding — preferred calls, half credit for acceptable.
  {
    if (bidding.length) {
      const scores = bidding.map((b) => (b.result === "preferred" ? 1 : b.result === "acceptable" ? 0.5 : 0));
      const rate = mean(scores);
      pillars.push({
        key: "bidding", label: PILLAR_LABEL.bidding, value: clamp(1000 + (rate - 0.55) * 360), sampleSize: bidding.length,
        trend: trendOf(scores),
        note: `${bidding.filter((b) => b.result === "preferred").length} of ${bidding.length} calls were the reviewed best.`,
      });
    }
  }

  if (pillars.length === 0) {
    return { overall: null, band: "Unrated", pillars: [], basis: "Play a placement deal, a defence deal or a counting drill to get a rating." };
  }

  const totalW = pillars.reduce((n, p) => n + WEIGHT[p.key], 0);
  const overall = clamp(pillars.reduce((n, p) => n + p.value * (WEIGHT[p.key] / totalW), 0), 750, 1500);

  return {
    overall,
    band: bandFor(overall),
    pillars: pillars.sort((a, b) => WEIGHT[b.key] - WEIGHT[a.key]),
    basis: `Weighted across ${pillars.map((p) => p.label.toLowerCase()).join(", ")}. Updates as you play.`,
  };
}
