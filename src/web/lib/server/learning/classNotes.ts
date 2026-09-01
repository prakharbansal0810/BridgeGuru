import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { classNotesLimiter } from "../rateLimit";
import { resolveOccurrenceParticipant } from "../booking/occurrenceParticipant";

// Instructor-authored notes for one class occurrence — what was discussed,
// what to take away, and the action items — that the class's learners can
// refer back to once the instructor publishes them. One set per occurrence,
// keyed (instructorId, slotIndex, occurrenceDate) — the same computed
// occurrence identity the video-join and attendance code use.

export interface ClassNoteActionItem { text: string }

export interface ClassNoteView {
  instructorId: string;
  slotIndex: number;
  date: string;
  /** The class heading — "<instructor> · <date> · <start>:00–<end>:00". */
  subject: string;
  canEdit: boolean;
  exists: boolean;
  published: boolean;
  summary: string;
  discussionPoints: string[];
  learnings: string[];
  actionItems: ClassNoteActionItem[];
  updatedAt: string | null;
}

type Row = {
  summary: string; discussionPoints: string; learnings: string;
  actionItems: unknown; published: boolean; updatedAt: Date;
};

const lines = (s: string): string[] => s.split("\n").map((l) => l.trim()).filter(Boolean);

function view(
  base: { instructorId: string; slotIndex: number; date: string; subject: string; canEdit: boolean },
  row: Row | null,
): ClassNoteView {
  return {
    ...base,
    exists: row !== null,
    published: row?.published ?? false,
    summary: row?.summary ?? "",
    discussionPoints: row ? lines(row.discussionPoints) : [],
    learnings: row ? lines(row.learnings) : [],
    actionItems: row ? ((row.actionItems ?? []) as ClassNoteActionItem[]) : [],
    updatedAt: row ? row.updatedAt.toISOString() : null,
  };
}

async function requireLimit(userId: string): Promise<void> {
  if (!classNotesLimiter.check(userId).allowed) throw new HttpError(429, "Slow down a moment.");
}

/** Read the notes for one occurrence. A learner sees them only once published. */
export async function getClassNote(
  callerId: string,
  instructorId: string,
  slotIndex: number,
  date: string,
): Promise<ClassNoteView> {
  await requireLimit(callerId);
  const p = await resolveOccurrenceParticipant(callerId, instructorId, slotIndex, date);
  const subject = `${p.instructorName} · ${date} · ${p.slot.start}:00–${p.slot.end}:00`;
  const base = { instructorId, slotIndex, date, subject, canEdit: p.isInstructor };

  const row = (await prisma.classNote.findUnique({
    where: { instructorId_slotIndex_occurrenceDate: { instructorId, slotIndex, occurrenceDate: date } },
  })) as Row | null;

  if (!p.isInstructor && (!row || !row.published)) {
    return view(base, null); // learner: nothing to show yet
  }
  return view(base, row);
}

export interface ClassNoteInput {
  summary?: string;
  discussionPoints?: string;
  learnings?: string;
  actionItems?: ClassNoteActionItem[];
  published?: boolean;
}

/** Create or update the notes for one occurrence. Instructor only. */
export async function saveClassNote(
  instructorId: string,
  slotIndex: number,
  date: string,
  input: ClassNoteInput,
): Promise<ClassNoteView> {
  await requireLimit(instructorId);
  const p = await resolveOccurrenceParticipant(instructorId, instructorId, slotIndex, date);
  if (!p.isInstructor) throw new HttpError(403, "Only the instructor can write class notes");

  const clean = {
    summary: (input.summary ?? "").slice(0, 4000),
    discussionPoints: (input.discussionPoints ?? "").slice(0, 20000),
    learnings: (input.learnings ?? "").slice(0, 20000),
    actionItems: (input.actionItems ?? [])
      .filter((a) => a && typeof a.text === "string" && a.text.trim())
      .slice(0, 50)
      .map((a) => ({ text: a.text.trim().slice(0, 500) })),
    published: !!input.published,
  };

  await prisma.classNote.upsert({
    where: { instructorId_slotIndex_occurrenceDate: { instructorId, slotIndex, occurrenceDate: date } },
    create: { instructorId, slotIndex, occurrenceDate: date, ...clean, actionItems: clean.actionItems as unknown as Prisma.InputJsonValue },
    update: { ...clean, actionItems: clean.actionItems as unknown as Prisma.InputJsonValue },
  });
  return getClassNote(instructorId, instructorId, slotIndex, date);
}

export interface ClassNoteListItem {
  slotIndex: number;
  date: string;
  published: boolean;
  hasContent: boolean;
  updatedAt: string;
}

/** Every occurrence the instructor has started notes for (dashboard index). */
export async function listInstructorClassNotes(instructorId: string): Promise<ClassNoteListItem[]> {
  const rows = await prisma.classNote.findMany({
    where: { instructorId },
    orderBy: { occurrenceDate: "desc" },
    take: 200,
  });
  return rows.map((r) => ({
    slotIndex: r.slotIndex,
    date: r.occurrenceDate,
    published: r.published,
    hasContent: !!(r.summary || r.discussionPoints || r.learnings || (r.actionItems as unknown[]).length),
    updatedAt: r.updatedAt.toISOString(),
  }));
}

/** Published notes for the occurrences a learner is booked into (dashboard "class notes" links). */
export async function listLearnerClassNotes(
  learnerId: string,
): Promise<Array<{ instructorId: string; slotIndex: number; date: string; summary: string; updatedAt: string }>> {
  const bookings = await prisma.booking.findMany({
    where: { learnerId, status: "active" },
    select: { instructorId: true },
  });
  const instructorIds = [...new Set(bookings.map((b) => b.instructorId))];
  if (!instructorIds.length) return [];
  const rows = await prisma.classNote.findMany({
    where: { instructorId: { in: instructorIds }, published: true },
    orderBy: { occurrenceDate: "desc" },
    take: 200,
  });
  // A learner only sees a note if one of *their* bookings covers that exact
  // occurrence — filter with the shared participant check.
  const out: Array<{ instructorId: string; slotIndex: number; date: string; summary: string; updatedAt: string }> = [];
  for (const r of rows) {
    try {
      await resolveOccurrenceParticipant(learnerId, r.instructorId, r.slotIndex, r.occurrenceDate);
      out.push({ instructorId: r.instructorId, slotIndex: r.slotIndex, date: r.occurrenceDate, summary: r.summary, updatedAt: r.updatedAt.toISOString() });
    } catch {
      /* not this learner's occurrence — skip */
    }
  }
  return out;
}
