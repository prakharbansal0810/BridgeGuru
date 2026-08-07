// Timezone-fit matching (task #56) — a lightweight "does this provider's
// schedule land in my waking hours" signal, not a real scheduling system.
// Confirmed scope: browser auto-detect only, no persistence, no new schema
// field — a provider's numeric UTC offset is derived from their existing
// `country` region code (Region.tz, already used for currency/fees) rather
// than adding a dedicated timezone field.

// A slot converted into the viewer's local time is considered a fit if it
// starts within this window — broad enough to cover "early riser" and
// "night owl" without calling a 5am or midnight start a fit for most people.
const WAKING_START_HOUR = 7;
const WAKING_END_HOUR = 22;

/** The viewer's own local UTC offset in hours (e.g. India = 5.5), from the browser. */
export function localOffsetHours(): number {
  return -new Date().getTimezoneOffset() / 60;
}

/** Converts an hour in the provider's local time to the viewer's local time (0-23.99, wraps). */
export function toViewerHour(providerHour: number, providerOffset: number, viewerOffset: number): number {
  let h = providerHour + (viewerOffset - providerOffset);
  h = h % 24;
  if (h < 0) h += 24;
  return h;
}

export function slotFitsViewer(providerStartHour: number, providerOffset: number, viewerOffset: number): boolean {
  const localStart = toViewerHour(providerStartHour, providerOffset, viewerOffset);
  return localStart >= WAKING_START_HOUR && localStart < WAKING_END_HOUR;
}

export function hasFittingSlot(
  slots: { start: number }[],
  providerOffset: number,
  viewerOffset: number
): boolean {
  return slots.some((s) => slotFitsViewer(s.start, providerOffset, viewerOffset));
}
