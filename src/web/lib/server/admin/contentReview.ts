import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { MISTAKE_THEME_SLUGS, MISTAKE_THEMES } from "../bridge/mistakeThemes";
import { SKELETONS } from "../bridge/dealGen";
import { DEFENCE_DEALS } from "../content/defenceDeals";
import { REVIEWED_CONCEPTS } from "../content/foundations";
import { REVIEWED_BIDDING_ITEMS } from "../bidding/items";
import { PRINCIPLES } from "../curriculum/principles";

// The launch content-review gate (release-audit.md): two trusted players sign
// off every reviewable item before the pilot. This is the checklist.

export type ItemKind =
  | "foundation" | "foundation_depth" | "mistake_theme" | "skeleton" | "defence_deal" | "bidding_item" | "principle";
export type ReviewStatus = "pending" | "reviewed" | "flagged";

const KIND_LABEL: Record<ItemKind, string> = {
  foundation: "Foundation concepts",
  foundation_depth: "Foundation snippets + quiz (new, unreviewed)",
  mistake_theme: "Mistake taxonomy",
  skeleton: "Deal skeletons",
  defence_deal: "Defence corpus",
  bidding_item: "Bidding items",
  principle: "Curriculum principles",
};
/** Kinds that gate the pilot per the release audit (card-play correctness). */
const LAUNCH_CRITICAL: ItemKind[] = ["mistake_theme", "skeleton", "defence_deal"];

function catalogue(): Array<{ kind: ItemKind; id: string; title: string }> {
  return [
    ...REVIEWED_CONCEPTS.map((c) => ({ kind: "foundation" as const, id: c.versionId, title: c.title })),
    ...REVIEWED_CONCEPTS.filter((c) => c.snippets?.length || c.quiz?.length).map((c) => ({
      kind: "foundation_depth" as const,
      id: `${c.versionId}:depth`,
      title: `${c.title} — ${c.snippets?.length ?? 0} passages, ${c.quiz?.length ?? 0} questions`,
    })),
    ...MISTAKE_THEME_SLUGS.map((s) => ({ kind: "mistake_theme" as const, id: s, title: MISTAKE_THEMES[s].label })),
    ...SKELETONS.map((s) => ({ kind: "skeleton" as const, id: s.versionId, title: s.title })),
    ...DEFENCE_DEALS.map((d) => ({ kind: "defence_deal" as const, id: d.versionId, title: d.title })),
    ...REVIEWED_BIDDING_ITEMS.map((b) => ({ kind: "bidding_item" as const, id: b.versionId, title: b.title })),
    ...PRINCIPLES.map((p) => ({ kind: "principle" as const, id: p.key, title: p.statement })),
  ];
}

export interface ReviewItem {
  kind: ItemKind;
  id: string;
  title: string;
  status: ReviewStatus;
  note: string | null;
  reviewerName: string | null;
  updatedAt: string | null;
}
export interface ContentReviewBoard {
  groups: Array<{ kind: ItemKind; label: string; launchCritical: boolean; reviewed: number; flagged: number; total: number; items: ReviewItem[] }>;
  summary: { reviewed: number; total: number; flagged: number; launchReady: boolean; launchCriticalRemaining: number };
}

export async function getContentReviewBoard(): Promise<ContentReviewBoard> {
  const items = catalogue();
  const rows = await prisma.contentReview.findMany({ include: { reviewer: { select: { displayName: true } } } });
  const byKey = new Map(rows.map((r) => [`${r.itemKind}:${r.itemId}`, r]));

  const enriched: ReviewItem[] = items.map((it) => {
    const r = byKey.get(`${it.kind}:${it.id}`);
    return {
      kind: it.kind,
      id: it.id,
      title: it.title,
      status: (r?.status as ReviewStatus) ?? "pending",
      note: r?.note ?? null,
      reviewerName: r?.reviewer?.displayName ?? null,
      updatedAt: r?.updatedAt.toISOString() ?? null,
    };
  });

  const groups = (Object.keys(KIND_LABEL) as ItemKind[]).map((kind) => {
    const groupItems = enriched.filter((i) => i.kind === kind);
    return {
      kind,
      label: KIND_LABEL[kind],
      launchCritical: LAUNCH_CRITICAL.includes(kind),
      reviewed: groupItems.filter((i) => i.status === "reviewed").length,
      flagged: groupItems.filter((i) => i.status === "flagged").length,
      total: groupItems.length,
      items: groupItems,
    };
  });

  const reviewed = enriched.filter((i) => i.status === "reviewed").length;
  const flagged = enriched.filter((i) => i.status === "flagged").length;
  const launchCriticalRemaining = enriched.filter(
    (i) => LAUNCH_CRITICAL.includes(i.kind) && i.status !== "reviewed",
  ).length;

  return {
    groups,
    summary: {
      reviewed,
      total: enriched.length,
      flagged,
      launchReady: launchCriticalRemaining === 0 && flagged === 0,
      launchCriticalRemaining,
    },
  };
}

export async function setContentReview(
  reviewerId: string,
  itemKind: ItemKind,
  itemId: string,
  status: ReviewStatus,
  note: string | undefined,
): Promise<ContentReviewBoard> {
  if (!catalogue().some((c) => c.kind === itemKind && c.id === itemId)) {
    throw new HttpError(404, "Unknown content item");
  }
  if (note && note.length > 600) throw new HttpError(400, "Keep the note under 600 characters");
  await prisma.contentReview.upsert({
    where: { itemKind_itemId: { itemKind, itemId } },
    create: { itemKind, itemId, status, note: note?.trim() || null, reviewerId },
    update: { status, note: note?.trim() || null, reviewerId },
  });
  return getContentReviewBoard();
}
