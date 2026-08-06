// Small, dependency-free date helpers, all operating on "YYYY-MM-DD" ISO
// date strings (never Date objects for calendar math — Date objects carry a
// timezone/time-of-day that calendar arithmetic like "next Tuesday" doesn't
// need and can easily get wrong across DST boundaries). This intentionally
// mirrors the equivalent helpers in src/frontend/screens/shared/data.js
// (todayISO, addDaysISO, nextWeekdayOnOrAfter) so the server generates the
// exact same class-session dates the prototype's UI already demonstrated.

/** Weekday names as used throughout the prototype's slot data ({day:"Mon",...}). */
const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/** Today's date as "YYYY-MM-DD", in the server's local timezone. */
export function todayISO(): string {
  return toISO(new Date());
}

/** Format a Date as "YYYY-MM-DD" (zero-padded, no time-of-day component). */
function toISO(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/** Parse a "YYYY-MM-DD" string into a Date at local midnight. */
function fromISO(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y as number, (m as number) - 1, d as number);
}

/** Add `days` (may be negative) to an ISO date string, returning a new ISO date string. */
export function addDaysISO(iso: string, days: number): string {
  const d = fromISO(iso);
  d.setDate(d.getDate() + days);
  return toISO(d);
}

/**
 * The first date on or after `startIso` that falls on `weekday`
 * (e.g. "the first Monday on or after 2026-08-06").
 * Used to anchor a weekly recurring slot's first occurrence to a booking's start date.
 */
export function nextWeekdayOnOrAfter(startIso: string, weekday: Weekday): string {
  const targetIdx = WEEKDAYS.indexOf(weekday);
  if (targetIdx < 0) throw new Error(`Invalid weekday: ${weekday}`);
  const start = fromISO(startIso);
  const diff = (targetIdx - start.getDay() + 7) % 7;
  return addDaysISO(startIso, diff);
}

/** Whole calendar days between two ISO dates (b - a); negative if b is before a. */
export function daysBetweenISO(a: string, b: string): number {
  return Math.round((fromISO(b).getTime() - fromISO(a).getTime()) / (24 * 60 * 60 * 1000));
}
