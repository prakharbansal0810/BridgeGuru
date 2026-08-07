// "Next class" shortcut (observation #1) — the single soonest upcoming
// occurrence for whichever role the signed-in user is looking at it as.
// Two shapes exist in the API: learner/instructor occurrences carry an
// explicit date already (LearnerOccurrence/InstructorOccurrence); seeker/
// host bookings are a weekly day-of-week + hour with no per-occurrence
// date (SeekerHostBookingSummary/HostOccurrence-ish), so "next" has to be
// computed from today's date the same way the seeker-dashboard reminder
// banner already does (see bookingReminders.ts's matching comment).
import { occurrenceDateTime } from "./bookingReminders";
import { DAYS, fmtHour, isoFromDate } from "./format";

export interface NextClassEntry {
  label: string;
  dateISO: string;
  start: number;
}

/** Earliest not-yet-finished occurrence from a list that already has an explicit date. */
export function nextFromDatedOccurrences<T extends { date: string; start: number; end: number }>(
  items: T[],
  labelFor: (item: T) => string,
  now: Date = new Date()
): NextClassEntry | null {
  const upcoming = items.filter((i) => occurrenceDateTime(i.date, i.end) > now);
  if (upcoming.length === 0) return null;
  const next = upcoming.reduce((a, b) =>
    occurrenceDateTime(a.date, a.start) <= occurrenceDateTime(b.date, b.start) ? a : b
  );
  return { label: labelFor(next), dateISO: next.date, start: next.start };
}

/** The next real calendar date a weekly `day` (e.g. "Tue") occurs, skipping to next week if today's own slot already started. */
export function nextDateForWeekday(day: string, start: number, now: Date = new Date()): string {
  const targetIdx = DAYS.indexOf(day as (typeof DAYS)[number]);
  if (targetIdx < 0) return isoFromDate(now);
  let diff = (targetIdx - now.getDay() + 7) % 7;
  if (diff === 0 && occurrenceDateTime(isoFromDate(now), start) <= now) diff = 7;
  const d = new Date(now);
  d.setDate(d.getDate() + diff);
  return isoFromDate(d);
}

/** Earliest upcoming weekly recurring booking (seeker/host side — no per-occurrence date on the wire). */
export function nextFromWeeklyBookings<T extends { day: string | null; start: number | null; end: number | null }>(
  items: T[],
  labelFor: (item: T) => string,
  now: Date = new Date()
): NextClassEntry | null {
  const withTimes = items.filter(
    (i): i is T & { day: string; start: number; end: number } => i.day !== null && i.start !== null && i.end !== null
  );
  if (withTimes.length === 0) return null;
  let best: { item: T & { day: string; start: number; end: number }; dateISO: string } | null = null;
  for (const item of withTimes) {
    const dateISO = nextDateForWeekday(item.day, item.start, now);
    if (!best || occurrenceDateTime(dateISO, item.start) < occurrenceDateTime(best.dateISO, best.item.start)) {
      best = { item, dateISO };
    }
  }
  if (!best) return null;
  return { label: labelFor(best.item), dateISO: best.dateISO, start: best.item.start };
}

export function fmtNextClass(entry: NextClassEntry, now: Date = new Date()): string {
  const isToday = entry.dateISO === isoFromDate(now);
  const when = isToday ? `today ${fmtHour(entry.start)}` : `${entry.dateISO} ${fmtHour(entry.start)}`;
  return `${entry.label} — ${when}`;
}
