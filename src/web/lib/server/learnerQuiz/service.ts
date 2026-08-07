import "server-only";
import { prisma } from "../db";
import { HttpError } from "../http";
import { QUIZ_QUESTIONS } from "./questions";

export interface PublicQuizQuestion {
  id: string;
  question: string;
  options: string[];
}

/** Question bank with `correctIndex` stripped — never send the answer key to the client. */
export function getQuizQuestions(): PublicQuizQuestion[] {
  return QUIZ_QUESTIONS.map(({ id, question, options }) => ({ id, question, options }));
}

export interface QuizResult {
  level: "beginner" | "improver" | "competitive";
  score: number;
  total: number;
}

// Flat score thresholds over QUIZ_QUESTIONS.length (12) questions — simple
// and defensible rather than per-question difficulty weighting, matching
// this project's "correctness over cleverness" convention elsewhere
// (see e.g. the timezone-fit or reminder-window thresholds).
function levelForScore(score: number, total: number): QuizResult["level"] {
  const ratio = score / total;
  if (ratio >= 0.75) return "competitive";
  if (ratio >= 0.4) return "improver";
  return "beginner";
}

/**
 * Grades a submitted quiz attempt and records the resulting level on the
 * user — a retake simply overwrites both `learnerLevel` and
 * `learnerLevelAssessedAt` (see the schema comment: no attempt-history
 * table at this project's scale).
 * @param answers - map of question id -> selected option index. Missing or
 *   out-of-range answers just count as wrong, not an error — a partially
 *   answered quiz should still grade, not 400.
 * @throws HttpError 404 if the user doesn't exist.
 */
export async function submitQuiz(userId: string, answers: Record<string, number>): Promise<QuizResult> {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");

  let score = 0;
  for (const q of QUIZ_QUESTIONS) {
    if (answers[q.id] === q.correctIndex) score++;
  }
  const total = QUIZ_QUESTIONS.length;
  const level = levelForScore(score, total);

  await prisma.user.update({
    where: { id: userId },
    data: { learnerLevel: level, learnerLevelAssessedAt: new Date() },
  });

  return { level, score, total };
}
