import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS, interactionOptionCount, foundationQuizPassMark, type FoundationInteraction, type ReviewedConcept } from "./foundations";

const byVersion = new Map(REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]));
export const FOUNDATION_PREVIEW_COUNT = 2;
const previewVersionIds = new Set(REVIEWED_CONCEPTS.slice(0, FOUNDATION_PREVIEW_COUNT).map((concept) => concept.versionId));

/** The interaction with every answer key removed, before it leaves the server. */
function publicInteraction(i: FoundationInteraction) {
  switch (i.mode) {
    case "pick_card": return { mode: i.mode, prompt: i.prompt, cards: i.cards };
    case "pick_seat": return { mode: i.mode, prompt: i.prompt, you: i.you, options: i.options };
    case "pick_target": return { mode: i.mode, prompt: i.prompt, label: i.label, targets: i.targets };
    case "play_card": return { mode: i.mode, prompt: i.prompt, hand: i.hand, led: i.led, trump: i.trump ?? null };
    case "trick_winner": return { mode: i.mode, prompt: i.prompt, trick: i.trick, trump: i.trump ?? null };
  }
}

export interface CheckOutcome { correct: boolean; legal: boolean; explanation: string }

/**
 * Grade a submitted index against a concept's check. Every mode sends one
 * index — into `hand` for `play_card`, into `trick` for `trick_winner`,
 * into the option list otherwise. `play_card` is the only three-outcome
 * check: an illegal play (didn't follow suit), a legal-but-not-taught play,
 * and the taught play.
 */
function gradeCheck(concept: ReviewedConcept, selectedIndex: number): CheckOutcome {
  const i = concept.interaction;
  if (i?.mode === "play_card") {
    if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= i.hand.length) {
      throw new HttpError(400, "Play one of the cards in your hand");
    }
    const played = i.hand[selectedIndex];
    const mustFollow = !!i.led && i.hand.some((c) => c.suit === i.led!.suit);
    if (mustFollow && played.suit !== i.led!.suit) return { correct: false, legal: false, explanation: i.illegal };
    if (i.correct.includes(selectedIndex)) return { correct: true, legal: true, explanation: i.explanation };
    return { correct: false, legal: true, explanation: i.legalWrong };
  }
  const key = i
    ? { correctIndex: i.correctIndex, explanation: i.explanation, optionCount: interactionOptionCount(i) }
    : { correctIndex: concept.knowledgeCheck.correctIndex, explanation: concept.knowledgeCheck.explanation, optionCount: concept.knowledgeCheck.options.length };
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= key.optionCount) {
    throw new HttpError(400, "Select one of the available answers");
  }
  return { correct: selectedIndex === key.correctIndex, legal: true, explanation: key.explanation };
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
  const { correct, legal, explanation } = gradeCheck(concept, selectedIndex);
  const now = new Date();
  const progress = await prisma.foundationProgress.upsert({
    where: { learnerId_conceptVersionId: { learnerId, conceptVersionId } },
    create: { learnerId, conceptVersionId, completedAt: correct ? now : null, lastAnswer: { selectedIndex, correct } },
    update: { completedAt: correct ? now : undefined, lastAnswer: { selectedIndex, correct } },
    select: { conceptVersionId: true, completedAt: true, updatedAt: true },
  });
  return { correct, legal, explanation, progress };
}

export function evaluateFoundationCheck(conceptVersionId: string, selectedIndex: number) {
  const concept = byVersion.get(conceptVersionId);
  if (!concept) throw new HttpError(404, "Reviewed foundation concept not found");
  const { correct, legal, explanation } = gradeCheck(concept, selectedIndex);
  return { correct, legal, explanation, progress: null };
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
