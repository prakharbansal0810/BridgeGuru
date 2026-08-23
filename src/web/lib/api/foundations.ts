import { get, post, put } from "./client";
import type { FoundationAnswerResult, FoundationsResponse, InstructorConceptAnnotation } from "./types";

export const foundationsApi = {
  foundations: () => get<FoundationsResponse>("/foundations"),
  answerFoundation: (conceptVersionId: string, selectedIndex: number) =>
    post<FoundationAnswerResult>("/foundations", { conceptVersionId, selectedIndex }),
  instructorAnnotations: () => get<{ annotations: InstructorConceptAnnotation[] }>("/instructor-annotations").then((response) => response.annotations),
  saveInstructorAnnotation: (conceptVersionId: string, note: string, overlays: InstructorConceptAnnotation["overlays"] = []) =>
    put<InstructorConceptAnnotation>("/instructor-annotations", { conceptVersionId, note, overlays }),
};
