import { InstructorDraft } from "../marketplace/instructorService";
import { HostDraft } from "../marketplace/hostService";
import { prisma } from "../../db";
import { HttpError } from "../../middleware/errorHandler";

// Admin-only service layer: deciding pending instructor/host applications,
// and CRUD on region/fee reference data (mirrors shared/data.js's
// PENDING/QUEUE decision flow and the addRegion/REG_FEE/FEE_SEEKER tables).
// Every route calling into this file is already behind requireRole("admin")
// (see admin/routes.ts) — nothing here re-checks authorization itself.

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
 * real, publicly-listed profile and marks the application decided.
 *
 * Mirrors approveApplication(queueIdx) in shared/data.js: pushes the draft
 * into the public profile table and marks the application decided, in one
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
          timezone: draft.timezone,
          languages: draft.languages,
          credential: draft.credential,
          bio: draft.bio,
          levels: draft.levels,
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
          timezone: draft.timezone,
          credential: draft.credential,
          bio: draft.bio,
          standard: draft.standard,
          system: draft.system,
          modes: draft.modes,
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

  return prisma.verificationApplication.update({
    where: { id: applicationId },
    data: { status: "rejected", deciderId, decidedAt: new Date(), rejectionReason: reason },
  });
}

/**
 * Register a new region with its initial provider/seeker fees.
 *
 * Mirrors addRegion(code, name, sym, tz, providerFee, seekerFee): create-only,
 * refuses to overwrite an existing region code rather than silently
 * clobbering its currency/timezone.
 *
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
 *
 * Not in the prototype (addRegion is create-only there) but a reasonable
 * real-admin-op addition: fees change without a whole new region existing.
 *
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
