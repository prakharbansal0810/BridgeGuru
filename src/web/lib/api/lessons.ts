import { get, patch, post } from "./client";
import type { InstructorLessonAssignment, LearnerLessonAssignment, LessonDocument, LessonDraft, PracticeDealSummary } from "./types";

export const lessonsApi={
  lessonDrafts:()=>get<{drafts:LessonDraft[]}>("/instructor-lessons").then(r=>r.drafts),
  lessonBuilder:()=>get<{drafts:LessonDraft[];aiEnabled:boolean}>("/instructor-lessons"),
  polishLesson:(id:string,brief:string)=>post<LessonDraft>(`/instructor-lessons/${id}/polish`,{brief}),
  importLesson:(document:LessonDocument)=>post<LessonDraft>("/instructor-lessons/import",{document}),
  practiceDealCatalog:()=>get<{deals:PracticeDealSummary[]}>("/instructor-lessons/practice-deals").then(r=>r.deals),
  createLessonDraft:(input:{level:"beginner"|"improver"|"competitive";objective:string;durationMinutes:number})=>post<LessonDraft>("/instructor-lessons",input),
  lessonDraft:(id:string)=>get<LessonDraft>(`/instructor-lessons/${id}`),
  reviseLessonDraft:(id:string,document:LessonDocument,note?:string)=>patch<LessonDraft>(`/instructor-lessons/${id}`,{document,note}),
  recordLessonOutcome:(id:string,outcome:"used"|"lightly_adapted"|"substantially_rewritten"|"rejected")=>post<LessonDraft>(`/instructor-lessons/${id}/outcome`,{outcome}),
  assignLesson:(id:string,input:{bookingId:string;slotIndex:number;occurrenceDate:string})=>post<LearnerLessonAssignment>(`/instructor-lessons/${id}/assign`,input),
  instructorLessonAssignments:()=>get<{assignments:InstructorLessonAssignment[]}>("/instructor-lessons/assignments").then(r=>r.assignments),
  learnerLessonAssignments:()=>get<{assignments:LearnerLessonAssignment[]}>("/learners/me/lessons").then(r=>r.assignments),
  completeLearnerLesson:(id:string,reflection?:string)=>patch<LearnerLessonAssignment>(`/learners/me/lessons/${id}`,{reflection}),
};
