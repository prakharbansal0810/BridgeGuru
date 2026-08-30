import { get, post, put } from "./client";
import type { FoundationAnswerResult, FoundationQuizResult, FoundationsResponse, InstructorConceptAnnotation } from "./types";

export const foundationsApi = {
  foundations: () => get<FoundationsResponse>("/foundations"),
  answerFoundation: (conceptVersionId: string, selectedIndex: number) =>
    post<FoundationAnswerResult>("/foundations", { conceptVersionId, selectedIndex }),
  answerFoundationQuiz: (conceptVersionId: string, answers: number[]) =>
    post<FoundationQuizResult>("/foundations/quiz", { conceptVersionId, answers }),
  instructorAnnotations: () => get<{ annotations: InstructorConceptAnnotation[] }>("/instructor-annotations").then((response) => response.annotations),
  saveInstructorAnnotation: (conceptVersionId: string, note: string, overlays: InstructorConceptAnnotation["overlays"] = []) =>
    put<InstructorConceptAnnotation>("/instructor-annotations", { conceptVersionId, note, overlays }),
};
