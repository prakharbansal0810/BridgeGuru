import { get, post } from "./client";
import type { QuizQuestion, QuizResult } from "./types";

export const learnerQuizApi = {
  quizQuestions: () => get<{ questions: QuizQuestion[] }>("/learner-quiz").then((r) => r.questions),
  submitQuiz: (answers: Record<string, number>) => post<QuizResult>("/learner-quiz", { answers }),
};
