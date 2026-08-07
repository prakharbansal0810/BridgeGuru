import "server-only";
import { Prisma } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";

// Service layer for the instructor side of the marketplace domain: applying
// for verification, checking application status, and reading the public
// (verified-only) instructor listing. See hostService.ts for the parallel
// host implementation.

/** Shape of an instructor application draft, as submitted by the applicant. */
export interface InstructorDraft {
  city: string;
  country: string;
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
  modes: string[]; // "inperson" | "online"
  offlineLocations?: string[];
  accomplishments?: string[];
}

/**
 * Submit (or resubmit) an instructor application for review. Creates the
 * pending application only — no InstructorProfile row yet, so nothing
 * appears in the public listing until an admin approves it.
 *
 * @param userId - the applicant's User.id (must already hold the
 *   `instructor` role — enforced before this runs).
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
 * Public listing — verified profiles only, ever. A profile row simply
 * doesn't exist until approval, so this query has no status filter to forget.
 */
export async function listInstructors() {
  const profiles = await prisma.instructorProfile.findMany({
    include: instructorInclude,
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
    include: instructorInclude,
  });
  if (!profile) throw new HttpError(404, "Instructor not found");
  return toPublicInstructor(profile);
}

// Pulls the user's hostProfile relation (just its userId — existence is all
// the cross-badge needs) alongside the usual displayName join, so
// "is this instructor also a live, verified partner host" is answered by
// the same query instead of a second round-trip. See toPublicInstructor's
// alsoHost field and hostService.ts's symmetric alsoInstructor.
const instructorInclude = {
  user: { select: { displayName: true, hostProfile: { select: { userId: true } } } },
} satisfies Prisma.InstructorProfileInclude;

/**
 * Shape a raw InstructorProfile (+ joined display name) into the JSON the
 * public /instructors endpoints return. Kept as one function so the public
 * field list only has to be maintained in one place.
 */
function toPublicInstructor(profile: Prisma.InstructorProfileGetPayload<{ include: typeof instructorInclude }>) {
  return {
    userId: profile.userId,
    name: profile.user.displayName,
    city: profile.city,
    country: profile.country,
    timezone: profile.timezone,
    languages: profile.languages,
    credential: profile.credential,
    bio: profile.bio,
    levels: profile.levels,
    modes: profile.modes,
    offlineLocations: profile.offlineLocations,
    accomplishments: profile.accomplishments,
    // The self-reported "I'd also like to be a partner" flag captured at
    // application time — kept for record-keeping, but the badge shown to
    // visitors is `alsoHost` below, which only trusts a profile that
    // actually, provably exists.
    alsoPartner: profile.alsoPartner,
    // True only when this person also has a live, verified HostProfile —
    // not just the self-reported alsoPartner flag above. See prisma/
    // seed.ts's Rukmini Menon record for real demo data behind this.
    alsoHost: profile.user.hostProfile !== null,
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
