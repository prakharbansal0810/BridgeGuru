// Milestone 3: server-side video access control — the payoff the original
// build plan called out for having a real backend at all. The prototype's
// equivalent (shared/data.js's videoRoomName/videoRoomURL, described in its
// own comment there) is explicit that it is front-end-only: anyone holding
// the raw meet.jit.si URL could join, because a static site has no
// authenticated backend to check "is this caller actually the instructor or
// a learner booked into this specific occurrence" before handing out the
// room. This module is that check, for real: the room name/URL for a class
// occurrence is only ever computed and returned to a caller who has just
// been verified — against real Booking rows, not client-supplied claims —
// to be either the instructor who owns it or a learner with an active
// booking covering it.
import crypto from "crypto";
import { prisma } from "../../db";
import { HttpError } from "../../middleware/errorHandler";
import { Slot, WEEKS_PER_MONTH, occurrencesForBooking } from "../booking/occurrences";

// HMAC, not the prototype's reversible-ish string hash — this backend can
// keep a real secret server-side, so the room name can be made genuinely
// unguessable (not just "not displayed") rather than merely obscured. In
// production this must be set to a long random value and kept out of
// version control (see .env.example); refusing to start with the
// placeholder default mirrors the CORS_ORIGINS fail-fast pattern in app.ts
// — a guessable room name in production is a real access-control hole, not
// a cosmetic one.
const DEV_DEFAULT_SECRET = "dev-only-insecure-video-room-secret";

function roomSecret(): string {
  const secret = process.env.VIDEO_ROOM_SECRET;
  if (secret) return secret;
  if (process.env.NODE_ENV === "production") {
    throw new Error("VIDEO_ROOM_SECRET must be set in production — refusing to start with a guessable room name.");
  }
  return DEV_DEFAULT_SECRET;
}

/** Deterministic-but-unguessable Jitsi room name for one class occurrence. */
function videoRoomName(instructorId: string, slotIndex: number, date: string): string {
  const raw = `${instructorId}|${slotIndex}|${date}`;
  const digest = crypto.createHmac("sha256", roomSecret()).update(raw).digest("hex").slice(0, 32);
  return `BridgeOS-${digest}`;
}

export interface JoinAccess {
  roomName: string;
  roomUrl: string;
  subject: string;
  isInstructor: boolean;
}

/**
 * Verify the caller may join a specific class occurrence and, if so, mint
 * the room details for it. This is the entire access-control boundary —
 * everything downstream (join-class page, Jitsi IFrame embed) just trusts
 * whatever this function returned.
 *
 * @param callerId - the signed-in user asking to join (req.user.id).
 * @param instructorId - whose class this is.
 * @param slotIndex - which of the instructor's weekly slots.
 * @param date - "YYYY-MM-DD" — which specific dated occurrence.
 * @throws HttpError 404 if the instructor has no verified profile, or no
 *   active booking has an occurrence at that exact (slotIndex, date) —
 *   deliberately the same message/status whether the class never existed or
 *   the caller just isn't allowed to know it does (see the 403 case below
 *   for why authorization failures are NOT distinguished this way).
 * @throws HttpError 403 if the caller is neither the instructor nor a
 *   learner with an active booking covering this exact occurrence. Kept
 *   distinct from 404 (unlike the login-enumeration pattern elsewhere in
 *   this codebase) because a signed-in user's own booking list already
 *   tells them which classes exist — this endpoint is reached by clicking a
 *   "join" link from a dashboard that only ever shows real classes, so a
 *   403 here doesn't leak anything a caller with a plausible reason to be
 *   asking couldn't already see.
 */
export async function resolveJoinAccess(
  callerId: string,
  instructorId: string,
  slotIndex: number,
  date: string
): Promise<JoinAccess> {
  const profile = await prisma.instructorProfile.findUnique({
    where: { userId: instructorId },
    include: { user: { select: { displayName: true } } },
  });
  if (!profile) throw new HttpError(404, "This class no longer exists");

  const slots = profile.slots as unknown as Slot[];
  const slot = slots[slotIndex];
  if (!slot) throw new HttpError(404, "This class no longer exists");

  const bookings = await prisma.booking.findMany({ where: { instructorId, status: "active" } });

  // Every learner (booking) whose recurrence actually lands on this exact
  // (slotIndex, date) — computed once and reused for both checks below,
  // rather than recomputing the same occurrence expansion twice.
  const bookingsCoveringThisOccurrence = bookings.filter((b) =>
    occurrencesForBooking(
      { id: b.id, slotIndices: b.slotIndices, occurrenceWeeks: b.termMonths * WEEKS_PER_MONTH, startDate: b.startDate },
      slots
    ).some((occ) => occ.slotIndex === slotIndex && occ.date === date)
  );

  // Whether or not the caller is authorized, first confirm the occurrence
  // itself is real (some booking, any learner's, actually covers it) —
  // otherwise "not your class" and "no such class" would both need to be
  // distinguished from a caller trying to probe for either fact.
  if (!bookingsCoveringThisOccurrence.length) throw new HttpError(404, "This class no longer exists");

  const isInstructor = callerId === instructorId;
  const callerHasBookingHere = bookingsCoveringThisOccurrence.some((b) => b.learnerId === callerId);

  if (!isInstructor && !callerHasBookingHere) {
    throw new HttpError(403, "You're not part of this class");
  }

  const roomName = videoRoomName(instructorId, slotIndex, date);
  const subject = `${profile.user.displayName} · ${date} · ${slot.start}:00–${slot.end}:00`;

  return {
    roomName,
    roomUrl: `https://meet.jit.si/${roomName}`,
    subject,
    isInstructor,
  };
}
