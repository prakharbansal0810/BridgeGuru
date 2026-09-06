import "server-only";
// Transactional (one-off, event-triggered) notifications — booking
// confirmed, application decided, a new report filed — as opposed to
// per-message notifications, which this app deliberately doesn't send
// (see MessageButton's/inbox's doc comments: the existing poll-on-visit
// design is the intentional alternative to spamming an email per chat
// message). Each function here is called right after the triggering
// write commits, never from inside the same transaction — same reasoning
// as issueVerificationToken in ../identity/verification.ts: a failed
// email/SMS must never roll back or fail an action (a booking, a
// decision, a report) that has already committed to the database.
import { prisma } from "../db";
import { logger } from "../logger";
import { getEmailProvider } from "./emailProvider";
import { getSmsProvider } from "./smsProvider";
import { BRAND_NAME } from "@/lib/brand";

interface Recipient {
  email: string | null;
  phone: string | null;
}

/**
 * Delivers to whichever contact channel the recipient has — email
 * preferred (it can carry a full message; SMS is deliberately terse). A
 * no-op for a recipient with neither (a child account, which never has
 * bookings/applications/reports of its own to be notified about anyway).
 * Delivery failure is caught and logged here, not thrown — the same
 * "losing a message is a UX gap, not a data-integrity one" reasoning
 * issueVerificationToken already established.
 */
async function deliver(recipient: Recipient, subject: string, text: string): Promise<void> {
  if (!recipient.email && !recipient.phone) return;
  try {
    if (recipient.email) {
      await getEmailProvider().send({ to: recipient.email, subject, text });
    } else if (recipient.phone) {
      await getSmsProvider().send(recipient.phone, `${subject}: ${text}`);
    }
  } catch (err) {
    logger.error({ err, subject }, "Transactional notification delivery failed");
  }
}

/** Notifies the learner right after their instructor booking is confirmed. */
export async function notifyInstructorBookingConfirmed(learnerId: string, instructorId: string): Promise<void> {
  const [learner, instructor] = await Promise.all([
    prisma.user.findUnique({ where: { id: learnerId }, select: { email: true, phone: true } }),
    prisma.user.findUnique({ where: { id: instructorId }, select: { displayName: true } }),
  ]);
  if (!learner || !instructor) return;
  await deliver(
    learner,
    `Your ${BRAND_NAME} class is booked`,
    `You're booked in with ${instructor.displayName}. See the schedule and join links on your learner dashboard.`
  );
}

/** Notifies the seeker right after their host booking is confirmed. */
export async function notifyHostBookingConfirmed(seekerId: string, hostId: string): Promise<void> {
  const [seeker, host] = await Promise.all([
    prisma.user.findUnique({ where: { id: seekerId }, select: { email: true, phone: true } }),
    prisma.user.findUnique({ where: { id: hostId }, select: { displayName: true } }),
  ]);
  if (!seeker || !host) return;
  await deliver(
    seeker,
    `Your ${BRAND_NAME} session is booked`,
    `You're booked in with ${host.displayName}. See the schedule and join links on your seeker dashboard.`
  );
}

/** Notifies an instructor/host applicant once an admin approves or rejects their application. */
export async function notifyApplicationDecided(
  applicantId: string,
  kind: "instructor" | "host",
  decision: "approved" | "rejected",
  reason?: string
): Promise<void> {
  const applicant = await prisma.user.findUnique({ where: { id: applicantId }, select: { email: true, phone: true } });
  if (!applicant) return;
  const roleLabel = kind === "instructor" ? "instructor" : "partner host";
  const text =
    decision === "approved"
      ? `Your application to become a ${BRAND_NAME} ${roleLabel} has been approved — you're now listed in the directory.`
      : `Your application to become a ${BRAND_NAME} ${roleLabel} was not approved this time.${reason ? ` Reason: ${reason}` : ""} You're welcome to submit a fresh application.`;
  await deliver(applicant, `Your ${BRAND_NAME} ${roleLabel} application was ${decision}`, text);
}

/** Notifies every admin when a new message/thread report is filed, so it doesn't sit unseen until someone happens to open the queue. */
export async function notifyAdminsNewReport(reporterId: string, reportedId: string): Promise<void> {
  const [admins, reporter, reported] = await Promise.all([
    prisma.user.findMany({ where: { roles: { some: { role: "admin" } } }, select: { email: true, phone: true } }),
    prisma.user.findUnique({ where: { id: reporterId }, select: { displayName: true } }),
    prisma.user.findUnique({ where: { id: reportedId }, select: { displayName: true } }),
  ]);
  const text = `${reporter?.displayName ?? "A user"} filed a report against ${reported?.displayName ?? "another user"}. Review it in the admin reports queue.`;
  await Promise.all(admins.map((admin) => deliver(admin, `New report filed on ${BRAND_NAME}`, text)));
}

/**
 * A "come back and keep your streak" daily-loop reminder. Called once a day
 * per active learner by the `daily-reminders` cron job (../cron/jobs.ts),
 * which the in-process scheduler runs — see ADR-013 and instrumentation.ts.
 * The /today page delivers the same nudge in-app on the learner's next
 * visit, so a missed send costs nothing. No-op when the learner has already
 * done everything today or has no contact channel (child accounts).
 */
export async function sendDailyLoopReminder(learnerId: string): Promise<void> {
  const { buildDailyLoopDigest } = await import("../habit/dailyLoop");
  const [digest, learner] = await Promise.all([
    buildDailyLoopDigest(learnerId),
    prisma.user.findUnique({ where: { id: learnerId }, select: { email: true, phone: true } }),
  ]);
  if (!digest || !digest.send || !learner) return;
  await deliver(learner, digest.subject, digest.body);
}
