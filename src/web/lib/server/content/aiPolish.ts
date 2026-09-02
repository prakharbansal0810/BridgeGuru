import "server-only";
// Optional LLM "polish" for instructor-authored teaching content (ADR-020).
//
// The animation studio and lesson builder generate content deterministically
// from the reviewed-concept spine. This module lets an *admin-authorised*
// instructor hand the LLM a brief and get the *wording* reshaped to match it —
// never the bridge facts, never which reviewed concept the content is tied to,
// never the card/auction/deal data. The result is re-validated (here for
// structure, and again by reviseAnimationDraft/reviseLessonDraft for schema)
// and the instructor reviews every scene/section before "Mark ready".
//
// Same "optional credential, real behaviour when set" shape as
// bridge/llmCommentary.ts (plain fetch to the Anthropic REST API, no SDK) —
// but this is button-initiated, so it throws on failure instead of silently
// no-op'ing.
import { isDeepStrictEqual } from "node:util";
import { prisma } from "../db";
import { HttpError } from "../http";
import { logger } from "../logger";
import { REVIEWED_CONCEPTS, type ReviewedConcept } from "./foundations";
import type { AnimationDocument, AnimationScene } from "./animationStudio";
import type { LessonDocument } from "./lessonBuilder";

const API_URL = "https://api.anthropic.com/v1/messages";
// Same tier as llmCommentary — Haiku, not Sonnet: a constrained "rewrite these
// prose fields to this brief, keep the facts" task, not open-ended reasoning.
const MODEL = "claude-haiku-4-5-20251001";

export const reviewedConceptByVersion = new Map<string, ReviewedConcept>(
  REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]),
);

export interface PolishUsage { model: string; inputTokens: number; outputTokens: number }

/** Whether an admin has switched the LLM tools on for this instructor. */
export async function instructorAiEnabled(instructorId: string): Promise<boolean> {
  const profile = await prisma.instructorProfile.findUnique({
    where: { userId: instructorId },
    select: { aiContentEnabled: true },
  });
  return !!profile?.aiContentEnabled;
}

/** Gate: only instructors an admin has switched on may call the polish tools. */
export async function assertAiContentAccess(instructorId: string): Promise<void> {
  if (!(await instructorAiEnabled(instructorId))) {
    throw new HttpError(403, "AI content generation isn't enabled for your account. Ask an admin to turn it on.");
  }
}

// ---- the Anthropic call -------------------------------------------------------

async function callModel(prompt: string, maxTokens: number): Promise<{ text: string; usage: PolishUsage }> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) throw new HttpError(503, "AI generation isn't configured on this deployment.");

  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: MODEL, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
    });
  } catch (err) {
    logger.warn({ err }, "AI polish request errored");
    throw new HttpError(502, "Couldn't reach the AI service. Your draft is unchanged — try again in a moment.");
  }
  if (!res.ok) {
    logger.warn({ status: res.status }, "AI polish request failed");
    throw new HttpError(502, "The AI service returned an error. Your draft is unchanged — try again in a moment.");
  }
  const body = await res.json().catch(() => null);
  const blocks: { type?: string; text?: string }[] = Array.isArray(body?.content) ? body.content : [];
  const text = blocks.find((b) => typeof b?.text === "string")?.text;
  if (typeof text !== "string" || !text.trim()) {
    logger.warn({ stopReason: body?.stop_reason, blockTypes: blocks.map((b) => b?.type) }, "AI polish response had no text");
    throw new HttpError(502, "The AI response was empty. Your draft is unchanged — try again in a moment.");
  }
  return {
    text,
    usage: {
      model: MODEL,
      inputTokens: Number(body?.usage?.input_tokens) || 0,
      outputTokens: Number(body?.usage?.output_tokens) || 0,
    },
  };
}

/** First `{` to last `}`, JSON.parse, tolerating prose around it. */
function extractJsonObject(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start === -1 || end === -1 || end < start) {
    throw new HttpError(502, "The AI response wasn't valid JSON. Your draft is unchanged — try again.");
  }
  try {
    return JSON.parse(text.slice(start, end + 1));
  } catch {
    throw new HttpError(502, "The AI response wasn't valid JSON. Your draft is unchanged — try again.");
  }
}

const DISCARDED = "The AI response changed content it isn't allowed to — discarded. Your draft is unchanged.";

// ---- animation polish -------------------------------------------------------

const ANIMATION_DATA_TYPES = new Set<AnimationScene["type"]>(["cards", "table", "auction", "deal"]);

function conceptFacts(concept: ReviewedConcept): string {
  return [
    `Title: ${concept.title}`,
    `Objective: ${concept.objective}`,
    `Explanation: ${concept.explanation}`,
    `Worked example: ${concept.example}`,
    `Common misconception: ${concept.misconception}`,
    `Instructor note: ${concept.instructorNote}`,
    `Knowledge check: ${concept.knowledgeCheck.question}`,
  ].join("\n");
}

function animationPrompt(doc: AnimationDocument, concept: ReviewedConcept, brief: string): string {
  return `You are helping a bridge instructor rewrite the WORDING of a short teaching animation so it matches their brief. The animation teaches ONE reviewed concept; its bridge facts and its card/deal data are fixed.

REVIEWED CONCEPT — the only bridge facts you may rely on. Do not assert anything beyond these:
${conceptFacts(concept)}

THE INSTRUCTOR'S BRIEF:
${brief.trim()}

THE CURRENT ANIMATION (JSON):
${JSON.stringify(doc, null, 2)}

Rewrite it to fit the brief. You MAY:
- rewrite "title", "teachingAngle", and every scene's "heading", "body" and "annotation"
- add, remove or reorder scenes of type "title", "explain" or "prompt" (keep 3 to 10 scenes total; the sum of every non-"deal" scene's "durationSeconds" must stay between 15 and 120)
- for a "prompt" scene, set "items" to exactly ["<the point revealed>", "<the one-line explanation>"]

You MUST NOT:
- change "conceptVersionId" or "schemaVersion"
- add, remove, reorder or edit any scene of type "cards", "table", "auction" or "deal" — copy each one through unchanged, keeping its "id", "type", "items", "deal" and "focusSeat" exactly
- assert any bridge fact the REVIEWED CONCEPT above does not support

Every scene needs a non-empty "heading" and "body", a unique short "id" (keep existing ids; new scenes get slugs like "explain-2"), and an integer "durationSeconds" from 2 to 20.

Respond with ONLY the resulting JSON object — no other text.`;
}

function isAnimationDocShape(v: unknown): v is AnimationDocument {
  const d = v as Partial<AnimationDocument>;
  return !!d && typeof d === "object" && Array.isArray(d.scenes) && d.scenes.every((s) => s && typeof s === "object" && typeof (s as AnimationScene).id === "string" && typeof (s as AnimationScene).type === "string");
}

/**
 * Send `doc` to the LLM with `brief`, then rebuild the result from `doc`'s own
 * structure — every "cards"/"table"/"auction"/"deal" scene is spliced back in
 * verbatim by id, so model drift on bridge data cannot survive. Throws 502 if
 * the model touched a data scene or the grounding. Schema validity is checked
 * downstream by reviseAnimationDraft.
 */
export async function polishAnimationDocument(
  doc: AnimationDocument,
  concept: ReviewedConcept,
  brief: string,
): Promise<{ document: AnimationDocument; usage: PolishUsage }> {
  const { text, usage } = await callModel(animationPrompt(doc, concept, brief), 8000);
  const parsed = extractJsonObject(text);
  if (!isAnimationDocShape(parsed)) throw new HttpError(502, "The AI response wasn't a valid animation. Your draft is unchanged — try again.");

  if (parsed.conceptVersionId !== doc.conceptVersionId || parsed.schemaVersion !== 1) throw new HttpError(502, DISCARDED);

  const original = new Map(doc.scenes.map((s) => [s.id, s]));
  const scenes: AnimationScene[] = parsed.scenes.map((s) => {
    if (ANIMATION_DATA_TYPES.has(s.type)) {
      const kept = original.get(s.id);
      if (!kept || kept.type !== s.type
        || !isDeepStrictEqual(kept.items ?? [], s.items ?? [])
        || !isDeepStrictEqual(kept.deal ?? null, s.deal ?? null)
        || (kept.focusSeat ?? null) !== (s.focusSeat ?? null)) {
        throw new HttpError(502, DISCARDED);
      }
      return kept; // splice the untouched original back in
    }
    return s;
  });

  // The model may reorder or drop prose scenes, but every data-bearing scene
  // in the original must survive — dropping one loses reviewed bridge data
  // just as surely as editing it.
  const keptDataIds = new Set(scenes.filter((s) => ANIMATION_DATA_TYPES.has(s.type)).map((s) => s.id));
  for (const s of doc.scenes) {
    if (ANIMATION_DATA_TYPES.has(s.type) && !keptDataIds.has(s.id)) throw new HttpError(502, DISCARDED);
  }

  const document: AnimationDocument = {
    schemaVersion: 1,
    conceptVersionId: doc.conceptVersionId,
    title: typeof parsed.title === "string" && parsed.title.trim() ? parsed.title : doc.title,
    teachingAngle: typeof parsed.teachingAngle === "string" && parsed.teachingAngle.trim() ? parsed.teachingAngle : doc.teachingAngle,
    scenes,
  };
  return { document, usage };
}

// ---- lesson polish ---------------------------------------------------------

function lessonPrompt(doc: LessonDocument, concepts: ReviewedConcept[], brief: string): string {
  return `You are helping a bridge instructor rewrite the WORDING of a lesson plan so it matches their brief. The lesson's reviewed concepts, timings and structure are fixed.

REVIEWED CONCEPTS — the only bridge facts you may rely on. Do not assert anything beyond these:
${concepts.map((c) => `--- ${c.title} ---\n${conceptFacts(c)}`).join("\n\n")}

THE INSTRUCTOR'S BRIEF:
${brief.trim()}

THE CURRENT LESSON (JSON):
${JSON.stringify(doc, null, 2)}

Rewrite it to fit the brief. You MAY rewrite: "title"; "objective"; each section's "objective", "explanation", "activity", "misconception" and "instructorNote"; each agenda phase's "detail"; each string in "checkpoints"; each string in "followUp".

You MUST NOT change: "learnerLevel"; "durationMinutes"; the number of sections or any section's "conceptVersionId", "minutes" or "animation"; the number of agenda phases or any phase's "kind", "title" or "minutes"; "demonstration"; "practice". Keep the same number of "checkpoints" and "followUp" entries.

Do not assert any bridge fact the REVIEWED CONCEPTS above do not support.

Respond with ONLY the resulting JSON object — no other text.`;
}

function str(v: unknown, fallback: string): string {
  return typeof v === "string" && v.trim() ? v : fallback;
}

/**
 * As polishAnimationDocument, for a LessonDocument: the LLM rewrites prose, we
 * rebuild from `doc`'s structure (concept links, timings, demonstration,
 * practice, agenda kinds all preserved). Grounding is re-checked downstream by
 * reviseLessonDraft.
 */
export async function polishLessonDocument(
  doc: LessonDocument,
  concepts: ReviewedConcept[],
  brief: string,
): Promise<{ document: LessonDocument; usage: PolishUsage }> {
  const { text, usage } = await callModel(lessonPrompt(doc, concepts, brief), 12000);
  const parsed = extractJsonObject(text) as Partial<LessonDocument>;
  if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.sections) || !Array.isArray(parsed.agenda)) {
    throw new HttpError(502, "The AI response wasn't a valid lesson. Your draft is unchanged — try again.");
  }
  if (parsed.sections.length !== doc.sections.length || parsed.agenda.length !== doc.agenda.length) throw new HttpError(502, DISCARDED);

  const document: LessonDocument = {
    title: str(parsed.title, doc.title),
    learnerLevel: doc.learnerLevel,
    objective: str(parsed.objective, doc.objective),
    durationMinutes: doc.durationMinutes,
    agenda: doc.agenda.map((phase, i) => ({ ...phase, detail: str(parsed.agenda?.[i]?.detail, phase.detail) })),
    sections: doc.sections.map((section, i) => {
      const p = parsed.sections?.[i];
      if (p && p.conceptVersionId !== undefined && p.conceptVersionId !== section.conceptVersionId) throw new HttpError(502, DISCARDED);
      return {
        ...section,
        objective: str(p?.objective, section.objective),
        explanation: str(p?.explanation, section.explanation),
        activity: str(p?.activity, section.activity),
        misconception: str(p?.misconception, section.misconception),
        instructorNote: str(p?.instructorNote, section.instructorNote),
      };
    }),
    demonstration: doc.demonstration,
    practice: doc.practice,
    checkpoints: doc.checkpoints.map((c, i) => str(parsed.checkpoints?.[i], c)),
    followUp: doc.followUp.map((f, i) => str(parsed.followUp?.[i], f)),
  };
  return { document, usage };
}
