// In-app booking reminder banner (task #57). Confirmed scope: computed
// client-side from data the dashboards already fetch — no new backend,
// no scheduler/cron infra, no push notifications. Pure functions here so
// both learner-dashboard (per-occurrence dates from the backend) and
// seeker-dashboard (a weekly day-of-week + hour, no per-occurrence dates)
// can share the same "is this soon" math despite fetching different shapes.

// How far ahead a session has to be before it stops being reminder-worthy.
// Wide enough that opening the dashboard in the morning still surfaces an
// evening class, narrow enough that it doesn't turn into a second copy of
// the full schedule list below it.
const REMINDER_WINDOW_HOURS = 3;

/** Combines a "YYYY-MM-DD" date with a fractional hour (e.g. 14.5 = 2:30pm) into a Date. */
export function occurrenceDateTime(dateISO: string, hour: number): Date {
  const d = new Date(dateISO + "T00:00:00");
  d.setMinutes(Math.round(hour * 60));
  return d;
}

/**
 * True if `[start, end)` on `date` is either already in progress or starts
 * within REMINDER_WINDOW_HOURS from `now`. Already-finished sessions are
 * never reminder-worthy, even if they started within the window.
 */
export function isReminderWorthy(dateISO: string, start: number, end: number, now: Date = new Date()): boolean {
  const startAt = occurrenceDateTime(dateISO, start);
  const endAt = occurrenceDateTime(dateISO, end);
  if (now >= endAt) return false;
  if (now >= startAt) return true; // already under way
  return startAt.getTime() - now.getTime() <= REMINDER_WINDOW_HOURS * 60 * 60 * 1000;
}

export function isInProgress(dateISO: string, start: number, end: number, now: Date = new Date()): boolean {
  return now >= occurrenceDateTime(dateISO, start) && now < occurrenceDateTime(dateISO, end);
}
