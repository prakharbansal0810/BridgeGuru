import "server-only";
// OTP-based login and password/PIN reset — both built on the same AuthCode
// model (see the schema comment on why it's separate from
// VerificationToken) and the same shape: a 6-digit code, delivered to the
// email or phone already on the account, typed back in by the user.
//
// Tells the person plainly what happened. These forms used to answer "a code
// is on its way" even when no account matched or nothing could be sent, to
// hide which emails and phones have accounts. That hid nothing: the password
// form (login() in service.ts) already says "No account found", by deliberate
// product choice. It did leave real people staring at an empty inbox. So each
// request* function now says whether the account exists, which channel the
// code went out on (masked, e.g. "p•••@gmail.com"), and when nothing could be
// sent at all. Guessing the code itself is still bounded by the rate limiters.
import crypto from "crypto";
import { AuthCodePurpose, Prisma, VerificationChannel } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";
import { logger } from "../logger";
import { getEmailProvider } from "../notify/emailProvider";
import { getSmsProvider } from "../notify/smsProvider";
import { hashCredential } from "./password";
import { findUserByIdentifier, normalizePhone, toPublicUser } from "./service";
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

type DeliveryTarget = { channel: VerificationChannel; recipient: string };

/**
 * Whether sign-in and reset codes may be sent by text message.
 * Off by default; set AUTH_CODES_BY_SMS=true once the SMS provider can reach
 * any number (a paid account), and codes will be texted again.
 * @returns true only when the setting is exactly "true"
 */
export function smsCodesEnabled(): boolean {
  return process.env.AUTH_CODES_BY_SMS === "true";
}

/** What the person is told after asking for a code: where it actually went. */
export type CodeDelivery = {
  /** The channel that worked: "email" or "phone". */
  channel: VerificationChannel;
  /** The address or number it went to, mostly hidden, e.g. "p•••@gmail.com" or "+91 •••••• 4866". */
  sentTo: string;
  /** True when the first choice failed and the code went to the other channel instead. */
  fellBack: boolean;
};

/**
 * Hides most of an email or phone number so the screen can say where the code
 * went without displaying the whole thing to whoever typed the identifier.
 * @param channel "email" or "phone"
 * @param recipient the full address or number on the account
 * @returns e.g. "p•••@gmail.com" or "+91 •••••• 4866"
 */
export function maskRecipient(channel: VerificationChannel, recipient: string): string {
  if (channel === "email") {
    const at = recipient.lastIndexOf("@");
    // Not a normal address: show nothing of it rather than guess.
    if (at < 1) return "your email";
    return `${recipient[0]}•••${recipient.slice(at)}`;
  }
  const digits = recipient.replace(/\D/g, "");
  // Indian numbers get their familiar "+91" shown; others just the last four digits.
  const prefix = recipient.startsWith("+91") ? "+91 " : "";
  return `${prefix}•••••• ${digits.slice(-4)}`;
}

/**
 * The order in which to try a user's contact details when sending a code:
 * the kind they typed first (a phone number → SMS, an email → email), then
 * the other one as a backup, so a code still arrives when one service is down.
 * While texts are switched off (smsCodesEnabled), only the email is used.
 * @returns an empty list for child accounts (username + PIN, no email or
 *   phone), which can't receive a code at all — see the route handler's guard.
 */
function deliveryTargets(user: { email: string | null; phone: string | null }, typedIdentifier: string): DeliveryTarget[] {
  const targets: DeliveryTarget[] = [];
  if (user.email) targets.push({ channel: "email", recipient: user.email });
  // Texts are off unless switched on: the SMS account (a Twilio trial) can only
  // reach a few pre-approved numbers, so for everyone else a text never arrives.
  if (user.phone && smsCodesEnabled()) targets.push({ channel: "phone", recipient: user.phone });
  // The person signed in with their phone number, so text them first.
  if (normalizePhone(typedIdentifier) && targets.length === 2) targets.reverse();
  return targets;
}

/**
 * Creates one code and sends it, trying each of the user's contact channels in
 * turn until one succeeds.
 * @returns where the code actually went, so the screen can say so.
 * @throws HttpError 400 for a child account (no email or phone to send to),
 *   503 when every channel failed, so the person is told to use their
 *   password instead of waiting for a code that will never come.
 */
async function issueAndDeliverCode(
  user: { id: string; email: string | null; phone: string | null },
  typedIdentifier: string,
  purpose: AuthCodePurpose
): Promise<CodeDelivery> {
  const targets = deliveryTargets(user, typedIdentifier);
  // Nothing to send to. Either a child login (no email or phone at all), or an
  // account with only a phone number while texts are switched off.
  if (targets.length === 0) {
    if (user.phone) {
      throw new HttpError(
        400,
        purpose === "login"
          ? "Codes are sent by email for now, and this account has no email address. Log in with your password instead."
          : "Reset codes are sent by email for now, and this account has no email address. Please ask the BridgeGuru team to reset it for you."
      );
    }
    throw new HttpError(
      400,
      purpose === "login"
        ? "This account signs in with a PIN. Use the Password tab."
        : "Child accounts reset their PIN from the parent's account."
    );
  }

  const code = await createAuthCode(user.id, targets[0].channel, purpose);
  for (const target of targets) {
    try {
      await deliverAuthCode(target.channel, target.recipient, code, purpose);
      const fellBack = target.channel !== targets[0].channel;
      // Arrived by the backup channel: record where it actually went.
      if (fellBack) {
        await prisma.authCode.update({ where: { code }, data: { channel: target.channel } });
      }
      return { channel: target.channel, sentTo: maskRecipient(target.channel, target.recipient), fellBack };
    } catch (err) {
      logger.error({ err, userId: user.id, channel: target.channel, purpose }, "Auth code delivery failed on this channel");
    }
  }
  logger.error({ userId: user.id, purpose, channelsTried: targets.map((t) => t.channel) }, "Auth code could not be delivered on any channel");
  // Nothing went out, so the unused code is useless: remove it.
  await prisma.authCode.deleteMany({ where: { code } });
  throw new HttpError(
    503,
    purpose === "login"
      ? "We couldn't send a code just now. Log in with your password, or try again in a few minutes."
      : "We couldn't send a reset code just now. Please try again in a few minutes."
  );
}

/** The reply when no account matches what was typed, worded for a real person. */
function noAccount(): HttpError {
  // A code only logs in to an account that already exists; it never creates one.
  return new HttpError(
    404,
    `No ${BRAND_NAME} account uses that email or phone number. The one time code is for logging in to an existing account, so please sign up first.`
  );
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
 * Sends a one-time sign-in code for an email or phone number.
 * @returns where the code went (masked), so the screen can tell the person.
 * @throws HttpError 404 if no account matches, 400 for a child account,
 *   503 if no channel could deliver it (see issueAndDeliverCode).
 */
export async function requestLoginCode(identifier: string): Promise<CodeDelivery> {
  const user = await findUserByIdentifier(identifier);
  // Unknown identifier: say so plainly, so the person can fix a typo or sign up.
  if (!user) throw noAccount();
  return issueAndDeliverCode(user, identifier, "login");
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

/**
 * Sends a password/PIN reset code. Same shape and replies as requestLoginCode.
 * @returns where the code went (masked).
 * @throws HttpError 404 if no account matches, 400 for a child account
 *   (their PIN is reset from the parent's account), 503 if nothing could be sent.
 */
export async function requestPasswordReset(identifier: string): Promise<CodeDelivery> {
  const user = await findUserByIdentifier(identifier);
  // Unknown identifier: say so plainly.
  if (!user) throw noAccount();
  return issueAndDeliverCode(user, identifier, "password_reset");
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
