import { get, patch, post } from "./client";
import type { LessonDocument, LessonDraft } from "./types";

export const lessonsApi={
  lessonDrafts:()=>get<{drafts:LessonDraft[]}>("/instructor-lessons").then(r=>r.drafts),
  createLessonDraft:(input:{level:"beginner"|"improver"|"competitive";objective:string;durationMinutes:number})=>post<LessonDraft>("/instructor-lessons",input),
  lessonDraft:(id:string)=>get<LessonDraft>(`/instructor-lessons/${id}`),
  reviseLessonDraft:(id:string,document:LessonDocument,note?:string)=>patch<LessonDraft>(`/instructor-lessons/${id}`,{document,note}),
  recordLessonOutcome:(id:string,outcome:"used"|"lightly_adapted"|"substantially_rewritten"|"rejected")=>post<LessonDraft>(`/instructor-lessons/${id}/outcome`,{outcome}),
};
