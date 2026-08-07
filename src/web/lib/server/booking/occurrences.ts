// Computes dated class occurrences from a Booking's weekly-recurring slots.
// Occurrences are computed on every read rather than stored as rows — see
// the Milestone 2 comment block in prisma/schema.prisma for why.
import { addDaysISO, nextWeekdayOnOrAfter, todayISO, Weekday } from "./dateUtils";

/** How many weekly occurrences one month of a term covers. */
export const WEEKS_PER_MONTH = 4;

/** The subset of an instructor/host's slot shape this module actually needs. */
export interface Slot {
  day: Weekday;
  start: number;
  end: number;
  fmt?: string;
  cap: number;
  enrolled: number;
}

/** The subset of a Booking row this module actually needs. */
export interface OccurrenceSourceBooking {
  id: string;
  slotIndices: number[];
  // Total weekly occurrences per booked slot. Instructor bookings pass
  // termMonths * WEEKS_PER_MONTH here; host bookings pass their
  // totalSessions directly (a host booking has no separate termMonths
  // field — see hostBookingService.ts) — kept as a plain occurrence count
  // rather than "termMonths" so this module doesn't need to know which
  // kind of booking it's expanding.
  occurrenceWeeks: number;
  startDate: Date;
}

export type OccurrenceStatus = "completed" | "today" | "upcoming";

export interface Occurrence {
  bookingId: string;
  slotIndex: number;
  date: string; // "YYYY-MM-DD"
  day: Weekday;
  start: number;
  end: number;
  fmt?: string;
  status: OccurrenceStatus;
}

/**
 * Every dated occurrence implied by one booking: one row per booked weekly
 * slot, per week of the term — minus any date the instructor/host has
 * declared a holiday/break on.
 *
 * Declared holidays are skipped, not compressed: a term booked for 12 weeks
 * still produces up to 12 dated rows minus however many land on a holiday,
 * it does NOT extend the term to make up the difference. That mirrors how
 * the registration wizard presents holidays ("classes won't run these
 * dates," not "your term is extended to compensate") — see
 * app/(shell)/register/instructor/page.tsx's HolidayBuilder.
 *
 * @param booking - the booking whose slotIndices/termMonths/startDate drive the schedule.
 * @param slots - the instructor/host's full slots array (booking.slotIndices index into this).
 * @param holidays - "YYYY-MM-DD" dates to skip, from the instructor/host's own `holidays` jsonb column.
 */
export function occurrencesForBooking(booking: OccurrenceSourceBooking, slots: Slot[], holidays: string[] = []): Occurrence[] {
  const startIso = toISODate(booking.startDate);
  const weeks = booking.occurrenceWeeks;
  const today = todayISO();
  const holidaySet = new Set(holidays);
  const out: Occurrence[] = [];

  for (const slotIndex of booking.slotIndices) {
    const slot = slots[slotIndex];
    if (!slot) continue; // slot was removed from the profile after this booking was made; skip rather than crash
    const first = nextWeekdayOnOrAfter(startIso, slot.day);
    for (let w = 0; w < weeks; w++) {
      const date = addDaysISO(first, w * 7);
      if (holidaySet.has(date)) continue;
      out.push({
        bookingId: booking.id,
        slotIndex,
        date,
        day: slot.day,
        start: slot.start,
        end: slot.end,
        fmt: slot.fmt,
        status: date < today ? "completed" : date === today ? "today" : "upcoming",
      });
    }
  }

  out.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
  return out;
}

export interface RosterEntry {
  bookingId: string;
  learnerId: string;
  learnerName: string;
  // Null if the learner hasn't taken the placement quiz yet — see
  // lib/server/learnerQuiz/service.ts. Surfaced here so an instructor
  // running a class can actually see who they're teaching is levelled at,
  // instead of finding out the hard way mid-class.
  learnerLevel: string | null;
}

export interface InstructorOccurrence {
  slotIndex: number;
  date: string;
  day: Weekday;
  start: number;
  end: number;
  fmt?: string;
  status: OccurrenceStatus;
  roster: RosterEntry[];
}

/**
 * One instructor's full occurrence calendar across all their active
 * bookings, grouped by (slotIndex, date) so a group class with several
 * learners becomes one row with a multi-entry roster instead of one row per
 * learner.
 *
 * @param bookings - every active Booking for this instructor, each carrying
 *   its learner's id/displayName (already joined by the caller).
 * @param slots - the instructor's slots array.
 * @param holidays - the instructor's declared holiday/break dates ("YYYY-MM-DD"), applied to every booking equally since they all share one instructor.
 */
export function instructorOccurrences(
  bookings: (OccurrenceSourceBooking & { learnerId: string; learnerName: string; learnerLevel: string | null })[],
  slots: Slot[],
  holidays: string[] = []
): InstructorOccurrence[] {
  const map = new Map<string, InstructorOccurrence>();

  for (const booking of bookings) {
    for (const occ of occurrencesForBooking(booking, slots, holidays)) {
      const key = `${occ.slotIndex}|${occ.date}`;
      let entry = map.get(key);
      if (!entry) {
        entry = {
          slotIndex: occ.slotIndex,
          date: occ.date,
          day: occ.day,
          start: occ.start,
          end: occ.end,
          fmt: occ.fmt,
          status: occ.status,
          roster: [],
        };
        map.set(key, entry);
      }
      entry.roster.push({
        bookingId: booking.id,
        learnerId: booking.learnerId,
        learnerName: booking.learnerName,
        learnerLevel: booking.learnerLevel,
      });
    }
  }

  return [...map.values()].sort((a, b) => (a.date === b.date ? a.start - b.start : a.date < b.date ? -1 : 1));
}

export interface LearnerOccurrence extends Occurrence {
  instructorId: string;
  instructorName: string;
}

/**
 * Every dated session across all of one learner's bookings (with any
 * instructor), most recent first.
 *
 * @param bookings - each carries its own instructor's `slots` AND
 *   `holidays`, unlike instructorOccurrences' single shared holidays list —
 *   one learner's bookings can span several different instructors, each
 *   with their own declared dates.
 */
export function learnerOccurrences(
  bookings: (OccurrenceSourceBooking & { instructorId: string; instructorName: string; slots: Slot[]; holidays?: string[] })[]
): LearnerOccurrence[] {
  const out: LearnerOccurrence[] = [];
  for (const booking of bookings) {
    for (const occ of occurrencesForBooking(booking, booking.slots, booking.holidays ?? [])) {
      out.push({ ...occ, instructorId: booking.instructorId, instructorName: booking.instructorName });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.start - b.start : a.date > b.date ? -1 : 1));
}

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
