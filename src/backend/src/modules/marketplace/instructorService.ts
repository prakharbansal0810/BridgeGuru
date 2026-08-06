import { Prisma } from "@prisma/client";
import { prisma } from "../../db";
import { HttpError } from "../../middleware/errorHandler";

// Service layer for the instructor side of the marketplace domain: applying
// for verification, checking application status, and reading the public
// (verified-only) instructor listing. Mirrors shared/data.js's
// INSTRUCTORS/PENDING/QUEUE arrays and their associated functions —
// see hostService.ts for the parallel host implementation.

/** Shape of an instructor application draft, as submitted by the applicant. */
export interface InstructorDraft {
  city: string;
  timezone: string;
  languages: string;
  credential: string;
  bio: string;
  levels: string[];
  alsoPartner?: boolean;
  years?: number;
  scheduleFrom: string; // ISO date
  scheduleTo: string;
  holidays?: unknown[];
  slots: unknown[];
  rates: unknown[];
}

/**
 * Submit (or resubmit) an instructor application for review.
 *
 * Mirrors shared/data.js's submitForReview("instructor", draft, evidence):
 * creates the pending application only — no InstructorProfile row yet, so
 * nothing appears in the public listing until an admin approves it.
 *
 * @param userId - the applicant's User.id (must already hold the
 *   `instructor` role — enforced by requireRole in routes.ts before this runs).
 * @param draft - the profile fields as filled in by the applicant; stored
 *   verbatim as jsonb until/unless an admin approves it into a real profile.
 * @param evidence - free-text credential/experience evidence for the admin
 *   reviewing the application (e.g. a certification reference or bio).
 * @throws HttpError 409 if the user already has a published profile, or
 *   already has a pending application (one at a time, resubmission only
 *   after a rejection).
 * @returns the newly created VerificationApplication row.
 */
export async function applyAsInstructor(userId: string, draft: InstructorDraft, evidence: string) {
  const existingProfile = await prisma.instructorProfile.findUnique({ where: { userId } });
  if (existingProfile) throw new HttpError(409, "You already have a published instructor profile");

  const pending = await prisma.verificationApplication.findFirst({
    where: { applicantId: userId, kind: "instructor", status: "pending" },
  });
  if (pending) throw new HttpError(409, "You already have an instructor application awaiting review");

  return prisma.verificationApplication.create({
    data: {
      applicantId: userId,
      kind: "instructor",
      draftData: draft as unknown as Prisma.InputJsonValue,
      evidence,
    },
  });
}

/**
 * Report where a given user's instructor application currently stands.
 *
 * Mirrors myApplicationStatus(kind, id) from shared/data.js.
 *
 * @param userId - the applicant's User.id.
 * @returns one of:
 *   - "verified" — a public InstructorProfile exists (application was approved).
 *   - "pending"  — the most recent application is still awaiting an admin decision.
 *   - "rejected" — the most recent application was declined (may reapply).
 *   - "none"     — no application has ever been submitted.
 */
export async function getInstructorApplicationStatus(userId: string): Promise<string> {
  const profile = await prisma.instructorProfile.findUnique({ where: { userId } });
  if (profile) return "verified";

  const application = await prisma.verificationApplication.findFirst({
    where: { applicantId: userId, kind: "instructor" },
    orderBy: { createdAt: "desc" },
  });
  if (!application) return "none";
  return application.status === "pending" ? "pending" : "rejected";
}

/**
 * List every publicly-visible instructor, most recently approved first.
 *
 * Public listing — verified profiles only, ever. A profile row simply
 * doesn't exist until approval (see applyAsInstructor's comment), so this
 * query has no status filter to forget.
 *
 * @returns an array of public-shaped instructor profiles (see toPublicInstructor).
 */
export async function listInstructors() {
  const profiles = await prisma.instructorProfile.findMany({
    include: { user: { select: { displayName: true } } },
    orderBy: { createdAt: "desc" },
  });
  return profiles.map(toPublicInstructor);
}

/**
 * Fetch a single instructor's public profile by their user id.
 * @throws HttpError 404 if no verified profile exists for that user.
 */
export async function getInstructor(userId: string) {
  const profile = await prisma.instructorProfile.findUnique({
    where: { userId },
    include: { user: { select: { displayName: true } } },
  });
  if (!profile) throw new HttpError(404, "Instructor not found");
  return toPublicInstructor(profile);
}

/**
 * Shape a raw InstructorProfile (+ joined display name) into the JSON the
 * public `/instructors` endpoints return. Kept as one function so the
 * public field list only has to be maintained in one place.
 */
function toPublicInstructor(
  profile: Prisma.InstructorProfileGetPayload<{ include: { user: { select: { displayName: true } } } }>
) {
  return {
    userId: profile.userId,
    name: profile.user.displayName,
    city: profile.city,
    timezone: profile.timezone,
    languages: profile.languages,
    credential: profile.credential,
    bio: profile.bio,
    levels: profile.levels,
    alsoPartner: profile.alsoPartner,
    taught: profile.taught,
    finished: profile.finished,
    playing: profile.playing,
    years: profile.years,
    scheduleFrom: profile.scheduleFrom,
    scheduleTo: profile.scheduleTo,
    holidays: profile.holidays,
    slots: profile.slots,
    rates: profile.rates,
    // Always "verified" in practice — the row doesn't exist otherwise (see
    // this function's callers) — but exposed explicitly rather than left
    // for a client to assume, so a frontend rendering a verification badge
    // has a real field to read instead of inferring it from presence alone.
    verificationStatus: profile.verificationStatus,
  };
}
