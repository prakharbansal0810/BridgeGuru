import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS, interactionOptionCount, foundationQuizPassMark, type FoundationInteraction, type ReviewedConcept } from "./foundations";

const byVersion = new Map(REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]));
export const FOUNDATION_PREVIEW_COUNT = 2;
const previewVersionIds = new Set(REVIEWED_CONCEPTS.slice(0, FOUNDATION_PREVIEW_COUNT).map((concept) => concept.versionId));

/** Drop the answer key from an interaction before it leaves the server (same as `correctIndex` on knowledgeCheck). */
function publicInteraction(interaction: FoundationInteraction) {
  const { correctIndex: _correctIndex, explanation: _explanation, ...rest } = interaction;
  void _correctIndex; void _explanation;
  return rest;
}

/** Where the answer for `conceptVersionId` actually lives — the interaction if it has one, otherwise the multiple-choice check. */
function gradedCheck(concept: ReviewedConcept): { correctIndex: number; explanation: string; optionCount: number } {
  if (concept.interaction) {
    return { correctIndex: concept.interaction.correctIndex, explanation: concept.interaction.explanation, optionCount: interactionOptionCount(concept.interaction) };
  }
  return { correctIndex: concept.knowledgeCheck.correctIndex, explanation: concept.knowledgeCheck.explanation, optionCount: concept.knowledgeCheck.options.length };
}

export function publicConcepts(previewOnly = false) {
  const concepts = previewOnly ? REVIEWED_CONCEPTS.slice(0, FOUNDATION_PREVIEW_COUNT) : REVIEWED_CONCEPTS;
  return concepts.map(({ instructorNote, knowledgeCheck, interaction, quiz, ...concept }) => {
    void instructorNote;
    return {
      ...concept,
      knowledgeCheck: { question: knowledgeCheck.question, options: knowledgeCheck.options },
      interaction: interaction ? publicInteraction(interaction) : undefined,
      // `snippets` is teaching text — no answer key to strip. The quiz goes
      // out without correctIndex/explanation.
      quiz: quiz?.map((q) => ({ question: q.question, options: q.options })),
    };
  });
}

export function isFoundationPreviewConcept(conceptVersionId: string) {
  return previewVersionIds.has(conceptVersionId);
}

export async function listFoundationProgress(learnerId: string) {
  return prisma.foundationProgress.findMany({
    where: { learnerId },
    select: { conceptVersionId: true, completedAt: true, updatedAt: true },
    orderBy: { updatedAt: "asc" },
  });
}

export async function answerFoundationCheck(learnerId: string, conceptVersionId: string, selectedIndex: number) {
  const concept = byVersion.get(conceptVersionId);
  if (!concept) throw new HttpError(404, "Reviewed foundation concept not found");
  const check = gradedCheck(concept);
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= check.optionCount) {
    throw new HttpError(400, "Select one of the available answers");
  }
  const correct = selectedIndex === check.correctIndex;
  const now = new Date();
  const progress = await prisma.foundationProgress.upsert({
    where: { learnerId_conceptVersionId: { learnerId, conceptVersionId } },
    create: { learnerId, conceptVersionId, completedAt: correct ? now : null, lastAnswer: { selectedIndex, correct } },
    update: { completedAt: correct ? now : undefined, lastAnswer: { selectedIndex, correct } },
    select: { conceptVersionId: true, completedAt: true, updatedAt: true },
  });
  return { correct, explanation: check.explanation, progress };
}

export function evaluateFoundationCheck(conceptVersionId: string, selectedIndex: number) {
  const concept = byVersion.get(conceptVersionId);
  if (!concept) throw new HttpError(404, "Reviewed foundation concept not found");
  const check = gradedCheck(concept);
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= check.optionCount) throw new HttpError(400, "Select one of the available answers");
  return { correct: selectedIndex === check.correctIndex, explanation: check.explanation, progress: null };
}

export interface FoundationQuizResult {
  results: Array<{ correct: boolean; correctIndex: number; explanation: string }>;
  score: number;
  total: number;
  passMark: number;
  passed: boolean;
}

/** Grade a whole-concept quiz. Marks the concept complete when the score clears the pass mark. */
export async function answerFoundationQuiz(
  learnerId: string | null,
  conceptVersionId: string,
  answers: number[],
): Promise<{ result: FoundationQuizResult; progress: { conceptVersionId: string; completedAt: Date | null; updatedAt: Date } | null }> {
  const concept = byVersion.get(conceptVersionId);
  if (!concept?.quiz?.length) throw new HttpError(404, "This concept has no quiz");
  const quiz = concept.quiz;
  if (!Array.isArray(answers) || answers.length !== quiz.length) {
    throw new HttpError(400, `Answer all ${quiz.length} questions`);
  }
  const results = quiz.map((q, i) => {
    const a = answers[i];
    if (!Number.isInteger(a) || a < 0 || a >= q.options.length) throw new HttpError(400, `Question ${i + 1}: pick one of the answers`);
    return { correct: a === q.correctIndex, correctIndex: q.correctIndex, explanation: q.explanation };
  });
  const score = results.filter((r) => r.correct).length;
  const passMark = foundationQuizPassMark(quiz.length);
  const passed = score >= passMark;
  const result: FoundationQuizResult = { results, score, total: quiz.length, passMark, passed };

  if (!learnerId) return { result, progress: null };
  const now = new Date();
  const progress = await prisma.foundationProgress.upsert({
    where: { learnerId_conceptVersionId: { learnerId, conceptVersionId } },
    create: { learnerId, conceptVersionId, completedAt: passed ? now : null, lastAnswer: { quiz: answers, score, passed } },
    update: { completedAt: passed ? now : undefined, lastAnswer: { quiz: answers, score, passed } },
    select: { conceptVersionId: true, completedAt: true, updatedAt: true },
  });
  return { result, progress };
}

export async function listInstructorAnnotations(instructorId: string) {
  return prisma.instructorConceptAnnotation.findMany({ where: { instructorId }, orderBy: { updatedAt: "desc" } });
}

export async function saveInstructorAnnotation(instructorId: string, input: { conceptVersionId: string; note: string; overlays?: unknown }) {
  if (!byVersion.has(input.conceptVersionId)) throw new HttpError(404, "Reviewed foundation concept not found");
  return prisma.instructorConceptAnnotation.upsert({
    where: { instructorId_conceptVersionId: { instructorId, conceptVersionId: input.conceptVersionId } },
    create: { instructorId, conceptVersionId: input.conceptVersionId, note: input.note.trim(), overlays: (input.overlays ?? []) as Prisma.InputJsonValue },
    update: { note: input.note.trim(), overlays: (input.overlays ?? []) as Prisma.InputJsonValue },
  });
}
