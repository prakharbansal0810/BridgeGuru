import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { REVIEWED_CONCEPTS, interactionOptionCount, type FoundationInteraction, type ReviewedConcept } from "./foundations";

const byVersion = new Map(REVIEWED_CONCEPTS.map((concept) => [concept.versionId, concept]));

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

export function publicConcepts() {
  return REVIEWED_CONCEPTS.map(({ instructorNote, knowledgeCheck, interaction, ...concept }) => {
    void instructorNote;
    return {
      ...concept,
      knowledgeCheck: { question: knowledgeCheck.question, options: knowledgeCheck.options },
      interaction: interaction ? publicInteraction(interaction) : undefined,
    };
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
