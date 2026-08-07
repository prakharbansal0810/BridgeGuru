import "server-only";
import { Prisma } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";

// Host-side mirror of instructorService.ts — same apply/status/list/get
// shape, same jsonb-draft-until-approved pattern. Kept here only where the
// host domain differs (no languages/levels/alsoPartner/taught-stats — hosts
// have standard/system/modes instead).

/** Shape of a host application draft, as submitted by the applicant. */
export interface HostDraft {
  city: string;
  country: string;
  timezone: string;
  credential: string;
  bio: string;
  standard: string;
  system: string;
  modes: string[];
  scheduleFrom: string;
  scheduleTo: string;
  holidays?: unknown[];
  slots: unknown[];
  rates: unknown[];
  accomplishments?: string[];
}

/**
 * Submit (or resubmit) a host application for review. See applyAsInstructor
 * in instructorService.ts for the full reasoning — identical shape here.
 * @throws HttpError 409 on an existing profile or an already-pending application.
 */
export async function applyAsHost(userId: string, draft: HostDraft, evidence: string) {
  const existingProfile = await prisma.hostProfile.findUnique({ where: { userId } });
  if (existingProfile) throw new HttpError(409, "You already have a published host profile");

  const pending = await prisma.verificationApplication.findFirst({
    where: { applicantId: userId, kind: "host", status: "pending" },
  });
  if (pending) throw new HttpError(409, "You already have a host application awaiting review");

  return prisma.verificationApplication.create({
    data: {
      applicantId: userId,
      kind: "host",
      draftData: draft as unknown as Prisma.InputJsonValue,
      evidence,
    },
  });
}

/**
 * Report where a given user's host application currently stands.
 * @returns "verified" | "pending" | "rejected" | "none" — see
 *   getInstructorApplicationStatus in instructorService.ts for the exact semantics.
 */
export async function getHostApplicationStatus(userId: string): Promise<string> {
  const profile = await prisma.hostProfile.findUnique({ where: { userId } });
  if (profile) return "verified";

  const application = await prisma.verificationApplication.findFirst({
    where: { applicantId: userId, kind: "host" },
    orderBy: { createdAt: "desc" },
  });
  if (!application) return "none";
  return application.status === "pending" ? "pending" : "rejected";
}

/** List every publicly-visible (verified) host, most recently approved first. */
export async function listHosts() {
  const profiles = await prisma.hostProfile.findMany({
    include: hostInclude,
    orderBy: { createdAt: "desc" },
  });
  return profiles.map(toPublicHost);
}

/**
 * Fetch a single host's public profile by their user id.
 * @throws HttpError 404 if no verified profile exists for that user.
 */
export async function getHost(userId: string) {
  const profile = await prisma.hostProfile.findUnique({
    where: { userId },
    include: hostInclude,
  });
  if (!profile) throw new HttpError(404, "Host not found");
  return toPublicHost(profile);
}

// See instructorService.ts's instructorInclude/alsoHost for the symmetric
// reasoning — this is the "also a live, verified instructor" direction.
const hostInclude = {
  user: { select: { displayName: true, instructorProfile: { select: { userId: true } } } },
} satisfies Prisma.HostProfileInclude;

/** Shape a raw HostProfile (+ joined display name) into public JSON. */
function toPublicHost(profile: Prisma.HostProfileGetPayload<{ include: typeof hostInclude }>) {
  return {
    userId: profile.userId,
    name: profile.user.displayName,
    city: profile.city,
    country: profile.country,
    timezone: profile.timezone,
    credential: profile.credential,
    bio: profile.bio,
    standard: profile.standard,
    system: profile.system,
    modes: profile.modes,
    accomplishments: profile.accomplishments,
    scheduleFrom: profile.scheduleFrom,
    scheduleTo: profile.scheduleTo,
    holidays: profile.holidays,
    slots: profile.slots,
    rates: profile.rates,
    verificationStatus: profile.verificationStatus,
    // True only when this person also has a live, verified InstructorProfile.
    alsoInstructor: profile.user.instructorProfile !== null,
  };
}
