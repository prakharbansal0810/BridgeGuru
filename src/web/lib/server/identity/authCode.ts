import "server-only";
// OTP-based login and password/PIN reset — both built on the same AuthCode
// model (see the schema comment on why it's separate from
// VerificationToken) and the same shape: a 6-digit code, delivered to the
// email or phone already on the account, typed back in by the user.
//
// Deliberately enumeration-safe throughout, unlike login() in service.ts
// (see that function's comment for why login itself was made to reveal
// existence on direct user request). A "forgot password" or "send me a
// sign-in code" form is a much more natural place for someone to probe
// which identifiers have accounts — every request* function below always
// returns success and only actually sends a code when a matching account
// exists, so the response never leaks that.
import crypto from "crypto";
import { AuthCodePurpose, Prisma, VerificationChannel } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";
import { logger } from "../logger";
import { getEmailProvider } from "../notify/emailProvider";
import { getSmsProvider } from "../notify/smsProvider";
import { hashCredential } from "./password";
import { findUserByIdentifier, toPublicUser } from "./service";
import { BRAND_NAME } from "@/lib/brand";

const TTL_MS: Record<AuthCodePurpose, number> = {
  login: 10 * 60 * 1000, // used right away, in the same browser tab that requested it
  password_reset: 15 * 60 * 1000, // a little longer — checking a phone/inbox and coming back takes a moment more
};

function generateCode(): string {
  return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
}

async function deliverAuthCode(
  channel: VerificationChannel,
  recipient: string,
  code: string,
  purpose: AuthCodePurpose
): Promise<void> {
  const label = purpose === "login" ? "sign-in code" : "password reset code";
  const ttlLabel = purpose === "login" ? "10 minutes" : "15 minutes";
  const message = `Your ${BRAND_NAME} ${label} is ${code}. It expires in ${ttlLabel}. Don't share it with anyone.`;
  if (channel === "email") {
    await getEmailProvider().send({ to: recipient, subject: `Your ${BRAND_NAME} ${label}`, text: message });
  } else {
    await getSmsProvider().send(recipient, message);
  }
}

/** Which channel a resolved user should receive a code on — email if they have one, otherwise phone. */
function channelFor(user: { email: string | null; phone: string | null }): { channel: VerificationChannel; recipient: string } | null {
  if (user.email) return { channel: "email", recipient: user.email };
  if (user.phone) return { channel: "phone", recipient: user.phone };
  return null; // child accounts (username+PIN, no email/phone) can't receive a code at all — see the route handler's guard
}

async function createAuthCode(userId: string, channel: VerificationChannel, purpose: AuthCodePurpose): Promise<string> {
  // Collision retry, same reasoning as createVerificationToken: a 6-digit
  // space has a real (if small) chance of colliding with another
  // outstanding code.
  for (let attempt = 1; attempt <= 5; attempt++) {
    const code = generateCode();
    try {
      await prisma.authCode.create({
        data: { userId, channel, purpose, code, expiresAt: new Date(Date.now() + TTL_MS[purpose]) },
      });
      return code;
    } catch (err) {
      const isUniqueViolation = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!isUniqueViolation || attempt === 5) throw err;
    }
  }
  throw new HttpError(500, "Could not generate a code"); // unreachable
}

/**
 * Request a one-time sign-in code for an identifier. Always succeeds from
 * the caller's point of view (enumeration-safe — see file header); silently
 * does nothing if the identifier doesn't match an account or belongs to a
 * child (no email/phone to send to).
 */
export async function requestLoginCode(identifier: string): Promise<void> {
  const user = await findUserByIdentifier(identifier);
  if (!user) return;
  const target = channelFor(user);
  if (!target) return;

  const code = await createAuthCode(user.id, target.channel, "login");
  try {
    await deliverAuthCode(target.channel, target.recipient, code, "login");
  } catch (err) {
    logger.error({ err, userId: user.id, channel: target.channel }, "Login code delivery failed");
  }
}

/**
 * Verify a sign-in code and, if valid, return the account it belongs to —
 * the route handler issues the session, same as a password login.
 * @throws HttpError 400 if the identifier/code pair doesn't match an
 *   outstanding, unexpired, unconsumed login code. Deliberately vague (not
 *   "wrong code" vs "no such user") — this endpoint doubles as a guess
 *   surface for the code itself, so it must not help narrow down either
 *   the identifier or the 6-digit space.
 */
export async function verifyLoginCode(identifier: string, code: string) {
  const user = await findUserByIdentifier(identifier);
  if (!user) throw new HttpError(400, "Invalid or expired code");

  const row = await prisma.authCode.findUnique({ where: { code } });
  if (!row || row.userId !== user.id || row.purpose !== "login" || row.consumedAt || row.expiresAt < new Date()) {
    throw new HttpError(400, "Invalid or expired code");
  }
  if (user.status !== "active") throw new HttpError(403, "This account is suspended");

  await prisma.authCode.update({ where: { id: row.id }, data: { consumedAt: new Date() } });
  return toPublicUser(user, user.roles.map((r) => r.role));
}

/** Request a password/PIN reset code. Enumeration-safe, same shape as requestLoginCode. */
export async function requestPasswordReset(identifier: string): Promise<void> {
  const user = await findUserByIdentifier(identifier);
  if (!user) return;
  const target = channelFor(user);
  if (!target) return; // child accounts reset their PIN through their guardian, not this flow — see the route handler's guard

  const code = await createAuthCode(user.id, target.channel, "password_reset");
  try {
    await deliverAuthCode(target.channel, target.recipient, code, "password_reset");
  } catch (err) {
    logger.error({ err, userId: user.id, channel: target.channel }, "Password reset code delivery failed");
  }
}

/**
 * Consume a password reset code and set a new password/PIN in one step.
 * @throws HttpError 400 if the identifier/code pair doesn't match an
 *   outstanding reset code (same "stay vague" reasoning as verifyLoginCode).
 */
export async function resetPassword(identifier: string, code: string, newPassword: string): Promise<void> {
  const user = await findUserByIdentifier(identifier);
  if (!user) throw new HttpError(400, "Invalid or expired code");

  const row = await prisma.authCode.findUnique({ where: { code } });
  if (!row || row.userId !== user.id || row.purpose !== "password_reset" || row.consumedAt || row.expiresAt < new Date()) {
    throw new HttpError(400, "Invalid or expired code");
  }

  const credentialHash = await hashCredential(newPassword);
  await prisma.$transaction([
    prisma.authCode.update({ where: { id: row.id }, data: { consumedAt: new Date() } }),
    prisma.user.update({ where: { id: user.id }, data: { credentialHash } }),
    // Resetting a password is exactly the moment every *other* session
    // should stop trusting the old credential — e.g. a device that stole
    // the account shouldn't stay signed in past a legitimate reset.
    prisma.session.deleteMany({ where: { userId: user.id } }),
  ]);
}
