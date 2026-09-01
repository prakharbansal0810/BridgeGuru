import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { findReviewedConcepts, REVIEWED_CONCEPTS, type ContentLevel } from "./foundations";
import { BRAND_NAME } from "@/lib/brand";
import { validateInstructorAnimationAttachments, type AnimationDocument } from "./animationStudio";
import { polishLessonDocument, reviewedConceptByVersion, type PolishUsage } from "./aiPolish";
import { PRACTICE_DEALS, practiceDealByVersion } from "./practiceDeals";
import { practiceJourneyByVersion } from "./practiceJourneys";

export interface LessonSection { conceptVersionId: string; title: string; objective: string; explanation: string; activity: string; misconception: string; instructorNote: string; minutes: number; animation?: { draftId:string;revisionId:string;revisionNumber:number;document:AnimationDocument } }
export interface LessonPracticeReference { dealVersionId:string;conceptVersionId:string;title:string;instruction:string;journeyVersionId?:string;biddingItemVersionId?:string }
/** One timed phase of the lesson's teaching arc. */
export interface LessonPhase { kind: "warm_up" | "teach" | "demonstrate" | "checkpoint" | "assign"; title: string; minutes: number; detail: string }
/** A reviewed deal promoted to an in-lesson worked demonstration. */
export interface LessonDemonstration { dealVersionId: string; conceptVersionId: string; title: string; contractLabel: string; talkingPoints: string[] }
export interface LessonDocument { title: string; learnerLevel: ContentLevel; objective: string; durationMinutes: number; agenda: LessonPhase[]; sections: LessonSection[]; demonstration?: LessonDemonstration; checkpoints: string[]; followUp: string[]; practice?:LessonPracticeReference[] }

// Fixed minutes reserved for the non-teaching phases, tuned by level; the
// rest of the hour is split across the concept "teach" phases.
const WARM_UP_MIN: Record<ContentLevel, number> = { beginner: 6, improver: 5, competitive: 4 };
const DEMO_MIN: Record<ContentLevel, number> = { beginner: 10, improver: 8, competitive: 7 };
const CHECKPOINT_MIN = 3;
const ASSIGN_MIN = 2;

function entryDealForConcept(conceptVersionId: string) {
  return PRACTICE_DEALS
    .filter((deal) => deal.conceptVersionId === conceptVersionId)
    .sort((a, b) => (a.rung ?? 1) - (b.rung ?? 1))[0];
}

export function generateGroundedLesson(level: ContentLevel, objective: string, durationMinutes: number): LessonDocument {
  const concepts = findReviewedConcepts(level, objective, durationMinutes <= 30 ? 2 : 3);

  // Demonstration: the entry-rung deal of the first concept that has one.
  const demoConcept = concepts.find((concept) => entryDealForConcept(concept.versionId));
  const demoDeal = demoConcept ? entryDealForConcept(demoConcept.versionId) : undefined;
  const demonstration: LessonDemonstration | undefined = demoConcept && demoDeal ? {
    dealVersionId: demoDeal.versionId,
    conceptVersionId: demoDeal.conceptVersionId,
    title: demoDeal.title,
    contractLabel: demoDeal.contractLabel,
    talkingPoints: [
      `Objective: ${demoConcept.objective}`,
      `Watch for: ${demoConcept.misconception}`,
      `Reviewed line: ${demoDeal.defaultInstruction}`,
    ],
  } : undefined;

  const reserved = WARM_UP_MIN[level] + CHECKPOINT_MIN + ASSIGN_MIN + (demonstration ? DEMO_MIN[level] : 0);
  const teachEach = Math.max(5, Math.floor(Math.max(durationMinutes - reserved, concepts.length * 5) / concepts.length));

  const sections = concepts.map((concept) => ({
    conceptVersionId: concept.versionId, title: concept.title, objective: concept.objective,
    explanation: concept.explanation, activity: concept.example, misconception: concept.misconception,
    instructorNote: concept.instructorNote, minutes: teachEach,
  }));

  const agenda: LessonPhase[] = [
    { kind: "warm_up", title: "Warm up", minutes: WARM_UP_MIN[level],
      detail: "Recap the previous session's key decision. Deal one hand and have the learner state the contract, the trick target, and their plan in a sentence before a card is played." },
    ...concepts.map((concept): LessonPhase => ({
      kind: "teach", title: `Teach — ${concept.title}`, minutes: teachEach,
      detail: `${concept.objective} ${concept.explanation} Watch for: ${concept.misconception}`,
    })),
    ...(demonstration ? [{
      kind: "demonstrate" as const, title: `Demonstrate — ${demonstration.title}`, minutes: DEMO_MIN[level],
      detail: `Play ${demonstration.title} (${demonstration.contractLabel}) together. Pause at the decision point and ask the learner what they would play and why before revealing the reviewed line.`,
    }] : []),
    { kind: "checkpoint", title: "Checkpoint", minutes: CHECKPOINT_MIN,
      detail: "Ask each check question aloud and have the learner explain the reasoning, not just pick an answer." },
    { kind: "assign", title: "Assign follow-up", minutes: ASSIGN_MIN,
      detail: "Assign the follow-up deal(s). Ask the learner to complete them before the next session and note any trick they were unsure about." },
  ];

  return {
    title: `${objective.trim()} · ${level} lesson`, learnerLevel: level, objective: objective.trim(), durationMinutes,
    agenda, sections, demonstration,
    checkpoints: concepts.map((concept) => concept.knowledgeCheck.question),
    followUp: concepts.map((concept) => `Complete the assigned deal for "${concept.title.toLowerCase()}" and be ready to explain one decision aloud.`),
    // One practice deal per lesson concept — the entry rung of its ladder.
    // The instructor adds harder rungs by hand as the learner progresses.
    practice: concepts.flatMap((concept) => {
      const entry = entryDealForConcept(concept.versionId);
      return entry ? [{ dealVersionId: entry.versionId, conceptVersionId: entry.conceptVersionId, title: entry.title, instruction: entry.defaultInstruction }] : [];
    }),
  };
}
export function validateGrounding(document: LessonDocument): void {
  const versions = new Set(REVIEWED_CONCEPTS.map((concept) => concept.versionId));
  if (!document.sections.length || document.sections.some((section) => !versions.has(section.conceptVersionId))) throw new HttpError(400, `Every lesson section must cite reviewed ${BRAND_NAME} content`);
  if (!document.agenda?.length) throw new HttpError(400, "A lesson needs a teaching agenda");
  const sectionVersions = new Set(document.sections.map((section) => section.conceptVersionId));
  if (document.demonstration) {
    const demoDeal = practiceDealByVersion(document.demonstration.dealVersionId);
    if (!demoDeal || demoDeal.conceptVersionId !== document.demonstration.conceptVersionId || !sectionVersions.has(document.demonstration.conceptVersionId)) {
      throw new HttpError(400, "The lesson demonstration must cite a reviewed deal for a concept in this lesson");
    }
  }
  if ((document.practice || []).some((reference) => {
    const deal = practiceDealByVersion(reference.dealVersionId);
    const journey=reference.journeyVersionId?practiceJourneyByVersion(reference.journeyVersionId):undefined;
    const journeyInvalid=reference.journeyVersionId
      ?!journey||journey.dealVersionId!==reference.dealVersionId||journey.biddingItemVersionId!==reference.biddingItemVersionId
      :!!reference.biddingItemVersionId;
    return !deal || deal.conceptVersionId !== reference.conceptVersionId || !sectionVersions.has(reference.conceptVersionId)||journeyInvalid;
  })) throw new HttpError(400, `Every practice deal must cite a reviewed concept in this lesson`);
}
function publicDraft(draft: { id:string; title:string; learnerLevel:string; objective:string; durationMinutes:number; status:string; outcome:string|null; createdAt:Date; updatedAt:Date; revisions:{id:string; revisionNumber:number; document:unknown; note:string|null; createdAt:Date}[] }) {
  const latest = draft.revisions.slice().sort((a,b) => b.revisionNumber-a.revisionNumber)[0];
  return { id:draft.id,title:draft.title,learnerLevel:draft.learnerLevel,objective:draft.objective,durationMinutes:draft.durationMinutes,status:draft.status,outcome:draft.outcome,createdAt:draft.createdAt,updatedAt:draft.updatedAt,revision:latest };
}
export async function createLessonDraft(instructorId:string,input:{level:ContentLevel;objective:string;durationMinutes:number}) {
  const document=generateGroundedLesson(input.level,input.objective,input.durationMinutes); validateGrounding(document);
  const draft=await prisma.lessonDraft.create({data:{instructorId,title:document.title,learnerLevel:input.level,objective:input.objective.trim(),durationMinutes:input.durationMinutes,conceptVersionIds:document.sections.map(s=>s.conceptVersionId),revisions:{create:{revisionNumber:1,document:document as unknown as Prisma.InputJsonValue,note:`Generated from reviewed ${BRAND_NAME} foundations`}}},include:{revisions:true}});
  return publicDraft(draft);
}
export async function listLessonDrafts(instructorId:string){const rows=await prisma.lessonDraft.findMany({where:{instructorId},include:{revisions:{orderBy:{revisionNumber:"desc"},take:1}},orderBy:{updatedAt:"desc"}});return rows.map(publicDraft);}
export async function getLessonDraft(instructorId:string,id:string){const row=await prisma.lessonDraft.findFirst({where:{id,instructorId},include:{revisions:true}});if(!row)throw new HttpError(404,"Lesson draft not found");return publicDraft(row);}
export async function reviseLessonDraft(instructorId:string,id:string,document:LessonDocument,note?:string){validateGrounding(document);await validateInstructorAnimationAttachments(instructorId,document.sections);const row=await prisma.lessonDraft.findFirst({where:{id,instructorId},include:{revisions:{orderBy:{revisionNumber:"desc"},take:1}}});if(!row)throw new HttpError(404,"Lesson draft not found");const updated=await prisma.lessonDraft.update({where:{id},data:{title:document.title,objective:document.objective,durationMinutes:document.durationMinutes,conceptVersionIds:document.sections.map(s=>s.conceptVersionId),status:"edited",revisions:{create:{revisionNumber:(row.revisions[0]?.revisionNumber||0)+1,document:document as unknown as Prisma.InputJsonValue,note:note?.trim()||null}}},include:{revisions:true}});return publicDraft(updated);}
export async function recordLessonOutcome(instructorId:string,id:string,outcome:"used"|"lightly_adapted"|"substantially_rewritten"|"rejected"){const result=await prisma.lessonDraft.updateMany({where:{id,instructorId},data:{outcome,status:outcome==="rejected"?"rejected":"taught"}});if(!result.count)throw new HttpError(404,"Lesson draft not found");return getLessonDraft(instructorId,id);}

async function recordAiUsage(instructorId: string, kind: string, subjectId: string, conceptVersionId: string, usage: PolishUsage) {
  await prisma.aiContentUsage.create({
    data: { instructorId, kind, subjectId, conceptVersionId, model: usage.model, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens },
  });
}

/** AI polish (ADR-020) — hand the LLM the brief + current lesson + its concepts'
 *  facts, get the prose reshaped, persist as an ordinary new revision
 *  (reviseLessonDraft re-runs validateGrounding). One AiContentUsage row per
 *  success. Caller must have checked assertAiContentAccess. */
export async function polishLessonDraft(instructorId: string, id: string, brief: string) {
  const draft = await prisma.lessonDraft.findFirst({ where: { id, instructorId }, include: { revisions: { orderBy: { revisionNumber: "desc" }, take: 1 } } });
  if (!draft) throw new HttpError(404, "Lesson draft not found");
  const current = draft.revisions[0]?.document as unknown as LessonDocument;
  const concepts = [...new Set(current.sections.map((s) => s.conceptVersionId))]
    .map((v) => reviewedConceptByVersion.get(v))
    .filter((c): c is NonNullable<typeof c> => !!c);
  if (!concepts.length) throw new HttpError(409, "This lesson's reviewed concepts are no longer available.");

  const { document, usage } = await polishLessonDocument(current, concepts, brief);
  const briefLine = brief.trim().split("\n")[0].slice(0, 120);
  const result = await reviseLessonDraft(instructorId, id, document, `AI polish · ${briefLine}`);
  await recordAiUsage(instructorId, "lesson_polish", id, current.sections[0]?.conceptVersionId ?? "", usage);
  return result;
}

/** Create a lesson draft from an externally-authored / exported document.
 *  validateGrounding is the gate; instructor reviews and marks ready as normal. */
export async function createLessonDraftFromDocument(instructorId: string, document: LessonDocument) {
  validateGrounding(document);
  await validateInstructorAnimationAttachments(instructorId, document.sections);
  const level = (["beginner", "improver", "competitive"].includes(document.learnerLevel) ? document.learnerLevel : "beginner") as ContentLevel;
  const draft = await prisma.lessonDraft.create({
    data: {
      instructorId, title: document.title.trim(), learnerLevel: level, objective: document.objective.trim(), durationMinutes: document.durationMinutes,
      conceptVersionIds: document.sections.map((s) => s.conceptVersionId),
      revisions: { create: { revisionNumber: 1, document: document as unknown as Prisma.InputJsonValue, note: "Imported JSON" } },
    },
    include: { revisions: true },
  });
  await recordAiUsage(instructorId, "lesson_import", draft.id, document.sections[0]?.conceptVersionId ?? "", { model: "import", inputTokens: 0, outputTokens: 0 });
  return publicDraft(draft);
}
