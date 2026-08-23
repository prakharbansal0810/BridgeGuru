import { get } from "./client";
import type { LearnerProgress } from "./types";

export const learningApi = {
  learnerProgress: () => get<LearnerProgress>("/learners/me/progress"),
  instructorLearnerProgress: (learnerId: string) => get<LearnerProgress>(`/instructors/me/learners/${learnerId}/progress`),
};
