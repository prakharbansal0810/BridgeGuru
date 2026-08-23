import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS } from "./foundations";

const byVersion = new Map(REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]));

export function publicConcepts() {
  return REVIEWED_CONCEPTS.map(({ instructorNote, knowledgeCheck, ...concept }) => {
    void instructorNote;
    return { ...concept, knowledgeCheck: { question: knowledgeCheck.question, options: knowledgeCheck.options } };
  });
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
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= concept.knowledgeCheck.options.length) {
    throw new HttpError(400, "Select one of the available answers");
  }
  const correct = selectedIndex === concept.knowledgeCheck.correctIndex;
  const now = new Date();
  const progress = await prisma.foundationProgress.upsert({
    where: { learnerId_conceptVersionId: { learnerId, conceptVersionId } },
    create: { learnerId, conceptVersionId, completedAt: correct ? now : null, lastAnswer: { selectedIndex, correct } },
    update: { completedAt: correct ? now : undefined, lastAnswer: { selectedIndex, correct } },
    select: { conceptVersionId: true, completedAt: true, updatedAt: true },
  });
  return { correct, explanation: concept.knowledgeCheck.explanation, progress };
}

export function evaluateFoundationCheck(conceptVersionId: string, selectedIndex: number) {
  const concept = byVersion.get(conceptVersionId);
  if (!concept) throw new HttpError(404, "Reviewed foundation concept not found");
  if (!Number.isInteger(selectedIndex) || selectedIndex < 0 || selectedIndex >= concept.knowledgeCheck.options.length) throw new HttpError(400, "Select one of the available answers");
  return { correct: selectedIndex === concept.knowledgeCheck.correctIndex, explanation: concept.knowledgeCheck.explanation, progress: null };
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
