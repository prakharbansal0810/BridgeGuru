import "server-only";
import { InstructorDraft } from "../marketplace/instructorService";
import { HostDraft } from "../marketplace/hostService";
import { HttpError } from "../http";
import { prisma } from "../db";
import { revokeAllSessions } from "../identity/service";
import { notifyApplicationDecided } from "../notify/transactional";

// Admin-only service layer: deciding pending instructor/host applications,
// and CRUD on region/fee reference data. Every route calling into this
// file is already behind requireRole("admin") — nothing here re-checks
// authorization itself.

/** The full admin review queue: every application still awaiting a decision, oldest first. */
export async function listPendingApplications() {
  return prisma.verificationApplication.findMany({
    where: { status: "pending" },
    include: { applicant: { select: { displayName: true, email: true, phone: true } } },
    orderBy: { createdAt: "asc" },
  });
}

/**
 * Approve a pending instructor/host application: publishes the draft as a
 * real, publicly-listed profile and marks the application decided, in one
 * transaction — an approval that half-completes (profile created, queue
 * row still says "pending") would be a confusing state to debug later.
 *
 * @param applicationId - the VerificationApplication.id to approve.
 * @param deciderId - the admin User.id making the decision (recorded for audit).
 * @throws HttpError 404 if no such application, 409 if already decided.
 * @returns the updated (now "approved") application row.
 */
export async function approveApplication(applicationId: string, deciderId: string) {
  const application = await prisma.verificationApplication.findUnique({ where: { id: applicationId } });
  if (!application) throw new HttpError(404, "Application not found");
  if (application.status !== "pending") throw new HttpError(409, "This application has already been decided");

  return prisma.$transaction(async (tx) => {
    if (application.kind === "instructor") {
      const draft = application.draftData as unknown as InstructorDraft;
      await tx.instructorProfile.create({
        data: {
          userId: application.applicantId,
          city: draft.city,
          country: draft.country,
          timezone: draft.timezone,
          languages: draft.languages,
          credential: draft.credential,
          bio: draft.bio,
          levels: draft.levels,
          modes: draft.modes,
          offlineLocations: draft.offlineLocations ?? [],
          accomplishments: draft.accomplishments ?? [],
          alsoPartner: draft.alsoPartner ?? false,
          years: draft.years ?? 0,
          scheduleFrom: new Date(draft.scheduleFrom),
          scheduleTo: new Date(draft.scheduleTo),
          holidays: (draft.holidays ?? []) as object,
          slots: draft.slots as object,
          rates: draft.rates as object,
        },
      });
    } else {
      const draft = application.draftData as unknown as HostDraft;
      await tx.hostProfile.create({
        data: {
          userId: application.applicantId,
          city: draft.city,
          country: draft.country,
          timezone: draft.timezone,
          credential: draft.credential,
          bio: draft.bio,
          standard: draft.standard,
          system: draft.system,
          modes: draft.modes,
          accomplishments: draft.accomplishments ?? [],
          scheduleFrom: new Date(draft.scheduleFrom),
          scheduleTo: new Date(draft.scheduleTo),
          holidays: (draft.holidays ?? []) as object,
          slots: draft.slots as object,
          rates: draft.rates as object,
        },
      });
    }

    return tx.verificationApplication.update({
      where: { id: applicationId },
      data: { status: "approved", deciderId, decidedAt: new Date() },
    });
  }).then(async (result) => {
    // Outside the transaction, deliberately — see
    // notifyInstructorBookingConfirmed's module doc comment for why.
    await notifyApplicationDecided(application.applicantId, application.kind, "approved");
    return result;
  });
}

/**
 * Reject a pending instructor/host application. No profile row is ever
 * created for a rejected application — the applicant may submit a fresh one.
 * @param reason - shown back to the applicant via getInstructorApplicationStatus/getHostApplicationStatus's callers.
 * @throws HttpError 404 if no such application, 409 if already decided.
 */
export async function rejectApplication(applicationId: string, deciderId: string, reason: string) {
  const application = await prisma.verificationApplication.findUnique({ where: { id: applicationId } });
  if (!application) throw new HttpError(404, "Application not found");
  if (application.status !== "pending") throw new HttpError(409, "This application has already been decided");

  const result = await prisma.verificationApplication.update({
    where: { id: applicationId },
    data: { status: "rejected", deciderId, decidedAt: new Date(), rejectionReason: reason },
  });
  await notifyApplicationDecided(application.applicantId, application.kind, "rejected", reason);
  return result;
}

/**
 * Register a new region with its initial provider/seeker fees. Create-only,
 * refuses to overwrite an existing region code rather than silently
 * clobbering its currency/timezone.
 * @throws HttpError 409 if the region code already exists — use updateFees
 *   to change an existing region's fees instead.
 */
export async function createRegion(input: {
  code: string;
  name: string;
  sym: string;
  tz: number;
  providerFee: number;
  seekerFee: number;
}) {
  const code = input.code.toUpperCase().trim();
  const existing = await prisma.region.findUnique({ where: { code } });
  if (existing) throw new HttpError(409, `Region ${code} already exists`);

  return prisma.$transaction(async (tx) => {
    const region = await tx.region.create({ data: { code, name: input.name, sym: input.sym, tz: input.tz } });
    await tx.fee.create({ data: { regionCode: code, feeType: "provider", amount: input.providerFee } });
    await tx.fee.create({ data: { regionCode: code, feeType: "seeker", amount: input.seekerFee } });
    return region;
  });
}

/**
 * Update an existing region's provider/seeker fees in place.
 * @throws HttpError 404 if the region code doesn't exist.
 */
export async function updateFees(code: string, providerFee: number, seekerFee: number) {
  const region = await prisma.region.findUnique({ where: { code: code.toUpperCase() } });
  if (!region) throw new HttpError(404, `Region ${code} not found`);

  await prisma.$transaction([
    prisma.fee.update({ where: { regionCode_feeType: { regionCode: region.code, feeType: "provider" } }, data: { amount: providerFee } }),
    prisma.fee.update({ where: { regionCode_feeType: { regionCode: region.code, feeType: "seeker" } }, data: { amount: seekerFee } }),
  ]);
}

/** All regions with their current fees — the source for any region/fee picker in a client. */
export async function listRegions() {
  return prisma.region.findMany({ include: { fees: true }, orderBy: { code: "asc" } });
}

/**
 * Every user account, most recently created first, with enough to identify
 * and act on one from an admin list (roles, status) without a second call.
 * Explicit `select` (not `include`) — this is an admin-facing list, but
 * still no reason to ever pull credentialHash out of the database at all.
 * @param query - optional case-insensitive substring match against
 *   displayName/email/phone/username — the admin "search for a user" box.
 */
export async function listUsers(query?: string) {
  return prisma.user.findMany({
    where: query
      ? {
          OR: [
            { displayName: { contains: query, mode: "insensitive" } },
            { email: { contains: query, mode: "insensitive" } },
            { phone: { contains: query, mode: "insensitive" } },
            { username: { contains: query, mode: "insensitive" } },
          ],
        }
      : undefined,
    select: {
      id: true,
      displayName: true,
      email: true,
      phone: true,
      username: true,
      status: true,
      createdAt: true,
      // Surfaced so the admin screen can show who is still stuck behind the
      // verification gate — the thing markUserVerified exists to clear.
      emailVerifiedAt: true,
      phoneVerifiedAt: true,
      roles: { select: { role: true } },
      // Present only for approved instructors; used by the AI-content toggle
      // on the Manage Accounts screen (ADR-020).
      instructorProfile: { select: { aiContentEnabled: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 200, // an admin search box, not a paginated table — plenty for this project's scale
  });
}

/**
 * Turn the LLM content-polish tools on or off for one instructor (ADR-020).
 * @throws HttpError 404 if the user has no instructor profile (not an
 *   approved instructor) — the toggle only makes sense for them.
 */
export async function setInstructorAiAccess(userId: string, enabled: boolean) {
  const result = await prisma.instructorProfile.updateMany({ where: { userId }, data: { aiContentEnabled: enabled } });
  if (!result.count) throw new HttpError(404, "That user isn't an approved instructor");
}

/**
 * Suspend, deactivate, or reactivate a user account. Suspend is punitive
 * (e.g. responding to a report — see resolveReport); deactivate is the
 * admin-driven equivalent of a user's own self-service deactivation (see
 * identity/service.ts's deactivateUser) — same effect, just initiated on
 * their behalf. Both non-active transitions revoke every existing session
 * immediately (this used to be a documented gap — a session issued before
 * a status change stayed valid until it naturally expired — closed here
 * since deactivation in particular needs to actually take effect right
 * away, not just block the next login).
 * @throws HttpError 404 if no such user.
 * @throws HttpError 400 if trying to suspend/deactivate an admin account
 *   (never reachable through this UI, but guarded here too — an admin
 *   locking themselves, or every admin, out is a self-inflicted outage
 *   worth refusing outright rather than trusting the client not to
 *   attempt it).
 */
export async function setUserStatus(userId: string, status: "active" | "suspended" | "deactivated") {
  const user = await prisma.user.findUnique({ where: { id: userId }, include: { roles: true } });
  if (!user) throw new HttpError(404, "User not found");
  if (status !== "active" && user.roles.some((r) => r.role === "admin")) {
    throw new HttpError(400, "Admin accounts can't be suspended or deactivated through this screen");
  }
  const updated = await prisma.user.update({ where: { id: userId }, data: { status } });
  if (status !== "active") await revokeAllSessions(userId);
  return updated;
}

/**
 * The report review queue — open reports (or a specific status) with
 * reporter/reported display names, oldest first so nothing sits unread
 * indefinitely. This screen doesn't itself suspend anyone — an admin who
 * decides action is warranted does that from the existing "manage
 * accounts" screen (setUserStatus above); this is deliberately just
 * triage, not a second place that can suspend a user.
 */
export async function listReports(status?: "open" | "reviewed" | "dismissed") {
  return prisma.messageReport.findMany({
    where: status ? { status } : undefined,
    include: {
      reporter: { select: { displayName: true, email: true } },
      reported: { select: { displayName: true, email: true } },
    },
    orderBy: { createdAt: "asc" },
    take: 200,
  });
}

/**
 * Marks a report reviewed or dismissed — the only state transition this
 * screen makes; the report itself is never deleted so there's always a
 * durable record of what was reported and by whom.
 * @throws HttpError 404 if no such report.
 * @throws HttpError 409 if it's already been decided.
 */
export async function resolveReport(reportId: string, reviewerId: string, status: "reviewed" | "dismissed") {
  const report = await prisma.messageReport.findUnique({ where: { id: reportId } });
  if (!report) throw new HttpError(404, "Report not found");
  if (report.status !== "open") throw new HttpError(409, "This report has already been decided");

  return prisma.messageReport.update({
    where: { id: reportId },
    data: { status, reviewedAt: new Date(), reviewedById: reviewerId },
  });
}

/**
 * Marks a user's contact channel verified on an admin's say-so, without
 * them ever clicking a link.
 *
 * Exists because outbound email is a console stub unless SENDGRID_API_KEY
 * is configured (see notify/emailProvider.ts). On such a deployment a
 * tester signs up, the verification link is written to the server log
 * rather than sent, and assertVerified then blocks them from booking. This
 * lets an admin vouch for the account instead — the pilot stopgap in
 * ADR-004, NOT a substitute for configuring a real provider.
 *
 * Stamps whichever channel the account actually has, preferring email.
 * Idempotent: an already-verified account keeps its original timestamp, so
 * repeated clicks don't rewrite history.
 *
 * @throws HttpError 404 if there is no such user
 * @throws HttpError 400 if the account has neither an email nor a phone to
 *   verify (a child account authenticates by username under a guardian and
 *   is exempt from the verification gate already).
 */
export async function markUserVerified(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) throw new HttpError(404, "User not found");

  if (user.emailVerifiedAt || user.phoneVerifiedAt) return user; // already vouched for

  if (user.email) {
    return prisma.user.update({ where: { id: userId }, data: { emailVerifiedAt: new Date() } });
  }
  if (user.phone) {
    return prisma.user.update({ where: { id: userId }, data: { phoneVerifiedAt: new Date() } });
  }
  throw new HttpError(400, "This account has no email or phone to verify");
}
