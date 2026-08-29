import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { findReviewedConcepts, REVIEWED_CONCEPTS, type ContentLevel } from "./foundations";
import { BRAND_NAME } from "@/lib/brand";
import { validateInstructorAnimationAttachments, type AnimationDocument } from "./animationStudio";
import { PRACTICE_DEALS, practiceDealByVersion } from "./practiceDeals";
import { practiceJourneyByVersion } from "./practiceJourneys";

export interface LessonSection { conceptVersionId: string; title: string; objective: string; explanation: string; activity: string; misconception: string; instructorNote: string; minutes: number; animation?: { draftId:string;revisionId:string;revisionNumber:number;document:AnimationDocument } }
export interface LessonPracticeReference { dealVersionId:string;conceptVersionId:string;title:string;instruction:string;journeyVersionId?:string;biddingItemVersionId?:string }
export interface LessonDocument { title: string; learnerLevel: ContentLevel; objective: string; durationMinutes: number; sections: LessonSection[]; followUp: string[]; practice?:LessonPracticeReference[] }

export function generateGroundedLesson(level: ContentLevel, objective: string, durationMinutes: number): LessonDocument {
  const concepts = findReviewedConcepts(level, objective, durationMinutes <= 30 ? 2 : 3);
  const usable = Math.max(durationMinutes - 8, concepts.length * 5);
  const minutes = Math.max(5, Math.floor(usable / concepts.length));
  return { title: `${objective.trim()} · ${level} lesson`, learnerLevel: level, objective: objective.trim(), durationMinutes,
    sections: concepts.map((concept) => ({ conceptVersionId: concept.versionId, title: concept.title, objective: concept.objective, explanation: concept.explanation, activity: concept.example, misconception: concept.misconception, instructorNote: concept.instructorNote, minutes })),
    followUp: concepts.map((concept) => `Review ${concept.title.toLowerCase()} and explain one decision in your own words.`),
    // One practice deal per lesson concept — the entry rung of its ladder.
    // The instructor adds harder rungs by hand as the learner progresses.
    practice: concepts.flatMap((concept) => {
      const entry = PRACTICE_DEALS
        .filter((deal) => deal.conceptVersionId === concept.versionId)
        .sort((a, b) => (a.rung ?? 1) - (b.rung ?? 1))[0];
      return entry ? [{ dealVersionId: entry.versionId, conceptVersionId: entry.conceptVersionId, title: entry.title, instruction: entry.defaultInstruction }] : [];
    }) };
}
export function validateGrounding(document: LessonDocument): void {
  const versions = new Set(REVIEWED_CONCEPTS.map((concept) => concept.versionId));
  if (!document.sections.length || document.sections.some((section) => !versions.has(section.conceptVersionId))) throw new HttpError(400, `Every lesson section must cite reviewed ${BRAND_NAME} content`);
  const sectionVersions = new Set(document.sections.map((section) => section.conceptVersionId));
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
