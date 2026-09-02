import "server-only";

import type { Prisma } from "@prisma/client";
import { isDeepStrictEqual } from "node:util";
import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS, type ReviewedConcept } from "./foundations";
import { validateAnimationDeal, type AnimationDeal } from "./dealStudio";
import { polishAnimationDocument, type PolishUsage } from "./aiPolish";

export type { AnimationDeal } from "./dealStudio";

export type AnimationSceneType = "title" | "table" | "cards" | "auction" | "explain" | "prompt" | "deal";

export interface AnimationScene {
  id: string;
  type: AnimationSceneType;
  durationSeconds: number;
  heading: string;
  body: string;
  annotation: string;
  items: string[];
  focusSeat?: "N" | "E" | "S" | "W";
  /** Present only on `deal` scenes — a full synthetic deal + its double-dummy play-through. */
  deal?: AnimationDeal;
}

export interface AnimationDocument {
  schemaVersion: 1;
  conceptVersionId: string;
  title: string;
  teachingAngle: string;
  scenes: AnimationScene[];
}

const conceptsByVersion = new Map(REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]));

function visualScene(concept: ReviewedConcept): AnimationScene {
  const common = { id: "visual", durationSeconds: 9, annotation: "" };
  switch (concept.id) {
    case "partnership-objective":
      return { ...common, type: "table", heading: "Two partnerships, one table", body: "North–South work together against East–West.", items: ["North + South", "East + West"], focusSeat: "N" };
    case "tricks-following":
      return { ...common, type: "cards", heading: "Follow the suit led", body: "A heart was led. If your hand contains a heart, choose one of those hearts.", items: ["♥3", "♥K", "♣A", "♠7"] };
    case "auction-contract":
      return { ...common, type: "auction", heading: "Calls build the contract", body: "Read the auction in order. The last bid becomes the contract when the remaining players pass.", items: ["1NT", "Pass", "3NT", "Pass", "Pass", "Pass"] };
    case "hand-evaluation":
      return { ...common, type: "cards", heading: "Strength and shape travel together", body: "Count high-card strength, then describe the distribution before selecting a call.", items: ["♠A", "♠Q", "♥K", "♦J", "♣10"] };
    case "partnership-fit":
      return { ...common, type: "auction", heading: "Show the fit", body: "Partner opens 1♠. Your four-card support brings the known combined length to at least eight.", items: ["1♠", "Pass", "3♠"] };
    case "declarer-plan":
      return { ...common, type: "table", heading: "Pause before playing from dummy", body: "Count top tricks by suit, locate potential extra tricks, then protect the entries you need.", items: ["Count winners", "Develop tricks", "Protect entries"], focusSeat: "S" };
    case "finesse":
      return { ...common, type: "cards", heading: "Lead toward the honour", body: "Keep the ace as control and lead toward the queen when the missing king may be onside.", items: ["A♠", "Q♠", "3♠", "2♠"] };
    default:
      // No hand-authored visual for this concept yet. Fall back to the
      // concept's own reviewed worked example as a prose scene rather than
      // a fixed card scene that is off-topic for all but one concept.
      return { ...common, type: "explain", heading: "A worked example", body: concept.example, items: [] };
  }
}

export function generateAnimationDocument(conceptVersionId: string, teachingAngle: string): AnimationDocument {
  const concept = conceptsByVersion.get(conceptVersionId);
  if (!concept) throw new HttpError(404, "Reviewed foundation concept not found");
  const angle = teachingAngle.trim();
  const document: AnimationDocument = {
    schemaVersion: 1,
    conceptVersionId,
    title: concept.title,
    teachingAngle: angle,
    scenes: [
      { id: "opening", type: "title", durationSeconds: 6, heading: concept.title, body: concept.objective, annotation: angle, items: [] },
      visualScene(concept),
      { id: "explanation", type: "explain", durationSeconds: 10, heading: "The core idea", body: concept.explanation, annotation: concept.instructorNote, items: [] },
      { id: "misconception", type: "explain", durationSeconds: 8, heading: "Watch for this", body: concept.misconception, annotation: "Invite the learner to correct the statement before revealing the explanation.", items: [] },
      { id: "check", type: "prompt", durationSeconds: 10, heading: "Pause and ask", body: concept.knowledgeCheck.question, annotation: "Let the learner explain their reasoning aloud.", items: [concept.knowledgeCheck.options[concept.knowledgeCheck.correctIndex], concept.knowledgeCheck.explanation] },
    ],
  };
  validateAnimationDocument(document, conceptVersionId);
  return document;
}

export function validateAnimationDocument(document: AnimationDocument, expectedConceptVersionId?: string): void {
  if (document.schemaVersion !== 1) throw new HttpError(400, "Unsupported animation document version");
  if (!conceptsByVersion.has(document.conceptVersionId) || (expectedConceptVersionId && document.conceptVersionId !== expectedConceptVersionId)) {
    throw new HttpError(400, "Animation must remain linked to its reviewed concept version");
  }
  if (!document.title.trim() || !document.teachingAngle.trim()) throw new HttpError(400, "Animation title and teaching angle are required");
  if (document.scenes.length < 3 || document.scenes.length > 10) throw new HttpError(400, "Animation must contain between 3 and 10 scenes");
  const ids = new Set<string>();
  let duration = 0;
  for (const scene of document.scenes) {
    if (!scene.id.trim() || ids.has(scene.id)) throw new HttpError(400, "Animation scene IDs must be unique");
    ids.add(scene.id);
    if (!["title", "table", "cards", "auction", "explain", "prompt", "deal"].includes(scene.type)) throw new HttpError(400, "Unsupported animation scene type");
    if (!Number.isInteger(scene.durationSeconds) || scene.durationSeconds < 2 || scene.durationSeconds > 20) throw new HttpError(400, "Each animation scene must last between 2 and 20 seconds");
    if (!scene.heading.trim() || !scene.body.trim()) throw new HttpError(400, "Every animation scene needs a heading and explanation");
    if (!Array.isArray(scene.items) || scene.items.length > 13) throw new HttpError(400, "Animation scenes can contain at most 13 visual items");
    if (scene.type === "deal") {
      validateAnimationDeal(scene.deal);
    } else {
      // A `deal` scene steps interactively and has no timed run, so it
      // does not count toward the 15–120s total.
      duration += scene.durationSeconds;
    }
  }
  const timedScenes = document.scenes.some((scene) => scene.type !== "deal");
  if (timedScenes && (duration < 15 || duration > 120)) throw new HttpError(400, "Animation must be between 15 and 120 seconds");
}

function publicDraft(draft: {
  id: string; conceptVersionId: string; title: string; teachingAngle: string; status: string; createdAt: Date; updatedAt: Date;
  revisions: { id: string; revisionNumber: number; document: unknown; note: string | null; createdAt: Date }[];
}) {
  const revision = draft.revisions.slice().sort((a, b) => b.revisionNumber - a.revisionNumber)[0];
  return { id: draft.id, conceptVersionId: draft.conceptVersionId, title: draft.title, teachingAngle: draft.teachingAngle, status: draft.status, createdAt: draft.createdAt, updatedAt: draft.updatedAt, revision };
}

export async function createAnimationDraft(instructorId: string, input: { conceptVersionId: string; teachingAngle: string }) {
  const document = generateAnimationDocument(input.conceptVersionId, input.teachingAngle);
  const draft = await prisma.animationDraft.create({
    data: {
      instructorId,
      conceptVersionId: document.conceptVersionId,
      title: document.title,
      teachingAngle: document.teachingAngle,
      revisions: { create: { revisionNumber: 1, document: document as unknown as Prisma.InputJsonValue, note: "Generated from reviewed foundation content" } },
    },
    include: { revisions: true },
  });
  return publicDraft(draft);
}

export async function listAnimationDrafts(instructorId: string) {
  const drafts = await prisma.animationDraft.findMany({ where: { instructorId }, include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } }, orderBy: { updatedAt: "desc" } });
  return drafts.map(publicDraft);
}

export async function getAnimationDraft(instructorId: string, id: string) {
  const draft = await prisma.animationDraft.findFirst({ where: { id, instructorId }, include: { revisions: true } });
  if (!draft) throw new HttpError(404, "Animation draft not found");
  return publicDraft(draft);
}

export async function reviseAnimationDraft(instructorId: string, id: string, document: AnimationDocument, note?: string) {
  const draft = await prisma.animationDraft.findFirst({ where: { id, instructorId }, include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } } });
  if (!draft) throw new HttpError(404, "Animation draft not found");
  validateAnimationDocument(document, draft.conceptVersionId);
  const updated = await prisma.animationDraft.update({
    where: { id },
    data: {
      title: document.title.trim(),
      teachingAngle: document.teachingAngle.trim(),
      status: "draft",
      revisions: { create: { revisionNumber: (draft.revisions[0]?.revisionNumber ?? 0) + 1, document: document as unknown as Prisma.InputJsonValue, note: note?.trim() || null } },
    },
    include: { revisions: true },
  });
  return publicDraft(updated);
}

export async function setAnimationStatus(instructorId: string, id: string, status: "draft" | "ready") {
  const result = await prisma.animationDraft.updateMany({ where: { id, instructorId }, data: { status } });
  if (!result.count) throw new HttpError(404, "Animation draft not found");
  return getAnimationDraft(instructorId, id);
}

async function recordAiUsage(instructorId: string, kind: string, subjectId: string, conceptVersionId: string, usage: PolishUsage) {
  await prisma.aiContentUsage.create({
    data: { instructorId, kind, subjectId, conceptVersionId, model: usage.model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
  });
}

/**
 * AI polish (ADR-020): hand the LLM the instructor's brief + the current
 * document + the reviewed concept's facts, get the *prose* reshaped, then
 * persist it as an ordinary new revision (reviseAnimationDraft re-runs
 * validateAnimationDocument and resets status to "draft" for review). One
 * AiContentUsage row per success. Caller must have checked assertAiContentAccess.
 */
export async function polishAnimationDraft(instructorId: string, id: string, brief: string) {
  const draft = await prisma.animationDraft.findFirst({ where: { id, instructorId }, include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } } });
  if (!draft) throw new HttpError(404, "Animation draft not found");
  const concept = conceptsByVersion.get(draft.conceptVersionId);
  if (!concept) throw new HttpError(409, "This animation's reviewed concept is no longer available.");
  const current = draft.revisions[0]?.document as unknown as AnimationDocument;

  const { document, usage } = await polishAnimationDocument(current, concept, brief);
  const briefLine = brief.trim().split("\n")[0].slice(0, 120);
  const result = await reviseAnimationDraft(instructorId, id, document, `AI polish · ${briefLine}`);
  await recordAiUsage(instructorId, "animation_polish", id, draft.conceptVersionId, usage);
  return result;
}

/** Create a draft from an externally-authored / exported animation document.
 *  validateAnimationDocument (no expected version — must cite *a* reviewed
 *  concept) is the gate; the instructor reviews and marks ready as normal. */
export async function createAnimationDraftFromDocument(instructorId: string, document: AnimationDocument) {
  validateAnimationDocument(document);
  const draft = await prisma.animationDraft.create({
    data: {
      instructorId,
      conceptVersionId: document.conceptVersionId,
      title: document.title.trim(),
      teachingAngle: document.teachingAngle.trim(),
      revisions: { create: { revisionNumber: 1, document: document as unknown as Prisma.InputJsonValue, note: "Imported JSON" } },
    },
    include: { revisions: true },
  });
  await recordAiUsage(instructorId, "animation_import", draft.id, document.conceptVersionId, { model: "import", inputTokens: 0, outputTokens: 0 });
  return publicDraft(draft);
}

export async function validateInstructorAnimationAttachments(instructorId: string, sections: Array<{ conceptVersionId: string; animation?: { draftId: string; revisionId: string; revisionNumber: number; document: AnimationDocument } }>) {
  const attachments = sections.flatMap((section) => section.animation ? [{ section, animation: section.animation }] : []);
  if (!attachments.length) return;
  const revisionIds = [...new Set(attachments.map(({ animation }) => animation.revisionId))];
  const revisions = await prisma.animationRevision.findMany({ where: { id: { in: revisionIds }, animationDraft: { instructorId, status: "ready" } }, include: { animationDraft: true } });
  const byId = new Map(revisions.map((revision) => [revision.id, revision]));
  for (const { section, animation } of attachments) {
    const saved = byId.get(animation.revisionId);
    if (!saved || saved.animationDraftId !== animation.draftId || saved.revisionNumber !== animation.revisionNumber || saved.animationDraft.conceptVersionId !== section.conceptVersionId) {
      throw new HttpError(400, "Every attached animation must be your ready revision for the same reviewed concept");
    }
    const savedDocument = saved.document as unknown as AnimationDocument;
    validateAnimationDocument(animation.document, section.conceptVersionId);
    if (!isDeepStrictEqual(savedDocument, animation.document)) throw new HttpError(400, "Attached animation content must match its saved revision");
  }
}
