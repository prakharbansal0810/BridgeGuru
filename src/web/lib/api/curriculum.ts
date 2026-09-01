import { get, post } from "./client";
import type { CurriculumOverview, PrincipleCardView, PrincipleGrade, ReviewQueue } from "./types";

export const curriculumApi = {
  curriculum: () => get<CurriculumOverview>("/curriculum"),
  reviewQueue: () => get<ReviewQueue>("/curriculum/review"),
  gradePrinciple: (principleKey: string, grade: PrincipleGrade) =>
    post<{ card: PrincipleCardView; correctIndex: number; explanation: string }>("/curriculum/review", { principleKey, grade }),
};
