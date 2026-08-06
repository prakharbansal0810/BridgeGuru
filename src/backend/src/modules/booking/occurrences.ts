// Computes dated class occurrences from a Booking's weekly-recurring slots.
// This is the server-side equivalent of shared/data.js's classSessionsFor /
// instructorOccurrences / learnerSessions — see the "Milestone 2" comment
// block in prisma/schema.prisma for why these are computed on every read
// rather than stored as rows.
import { addDaysISO, nextWeekdayOnOrAfter, todayISO, Weekday } from "./dateUtils";

/** How many weekly occurrences one month of a term covers — matches shared/data.js's WEEKS_PER_MONTH. */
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
 * slot, per week of the term. Mirrors classSessionsFor(booking, x) exactly.
 *
 * @param booking - the booking whose slotIndices/termMonths/startDate drive the schedule.
 * @param slots - the instructor/host's full slots array (booking.slotIndices index into this).
 */
export function occurrencesForBooking(booking: OccurrenceSourceBooking, slots: Slot[]): Occurrence[] {
  const startIso = toISODate(booking.startDate);
  const weeks = booking.occurrenceWeeks;
  const today = todayISO();
  const out: Occurrence[] = [];

  for (const slotIndex of booking.slotIndices) {
    const slot = slots[slotIndex];
    if (!slot) continue; // slot was removed from the profile after this booking was made; skip rather than crash
    const first = nextWeekdayOnOrAfter(startIso, slot.day);
    for (let w = 0; w < weeks; w++) {
      const date = addDaysISO(first, w * 7);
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
 * learner. Mirrors instructorOccurrences(x) exactly.
 *
 * @param bookings - every active Booking for this instructor, each carrying
 *   its learner's id/displayName (already joined by the caller).
 * @param slots - the instructor's slots array.
 */
export function instructorOccurrences(
  bookings: (OccurrenceSourceBooking & { learnerId: string; learnerName: string })[],
  slots: Slot[]
): InstructorOccurrence[] {
  const map = new Map<string, InstructorOccurrence>();

  for (const booking of bookings) {
    for (const occ of occurrencesForBooking(booking, slots)) {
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
      entry.roster.push({ bookingId: booking.id, learnerId: booking.learnerId, learnerName: booking.learnerName });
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
 * instructor), most recent first. Mirrors learnerSessions(who) exactly,
 * except sourced from real Booking rows keyed by learnerId rather than a
 * free-text "who" name.
 */
export function learnerOccurrences(
  bookings: (OccurrenceSourceBooking & { instructorId: string; instructorName: string; slots: Slot[] })[]
): LearnerOccurrence[] {
  const out: LearnerOccurrence[] = [];
  for (const booking of bookings) {
    for (const occ of occurrencesForBooking(booking, booking.slots)) {
      out.push({ ...occ, instructorId: booking.instructorId, instructorName: booking.instructorName });
    }
  }
  return out.sort((a, b) => (a.date === b.date ? a.start - b.start : a.date > b.date ? -1 : 1));
}

function toISODate(d: Date): string {
  return d.toISOString().slice(0, 10);
}
