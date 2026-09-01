import { get, put } from "./client";
import type { ClassNoteInput, ClassNoteListItem, ClassNoteView, LearnerClassNote } from "./types";

export const classNotesApi = {
  classNote: (instructorId: string, slotIndex: number, date: string) =>
    get<ClassNoteView>(`/instructors/${instructorId}/occurrences/${slotIndex}/${date}/notes`),
  saveClassNote: (instructorId: string, slotIndex: number, date: string, input: ClassNoteInput) =>
    put<ClassNoteView>(`/instructors/${instructorId}/occurrences/${slotIndex}/${date}/notes`, input),
  instructorClassNotes: () => get<{ notes: ClassNoteListItem[] }>("/instructors/me/class-notes").then((r) => r.notes),
  learnerClassNotes: () => get<{ notes: LearnerClassNote[] }>("/learners/me/class-notes").then((r) => r.notes),
};
