import "server-only";
import crypto from "crypto";
import { Prisma, VerificationChannel } from "@prisma/client";
import { HttpError } from "../http";
import { prisma } from "../db";
import { logger } from "../logger";
import { getEmailProvider } from "../notify/emailProvider";
import { getSmsProvider } from "../notify/smsProvider";
import { BRAND_NAME } from "@/lib/brand";

// Email is a click-through link — a long, unguessable token is normal and
// the 24h window matches how long people actually take to check email.
// Phone is a typed-in code — has to be short enough to read off an SMS and
// type by hand, which is also why it needs a much shorter window than the
// email link: a 6-digit space (1,000,000 values) is only safe against
// brute force with both a short expiry AND the rate limit on
// GET /api/auth/verify (see the route handler's verifyLimiter check).
const TTL_MS: Record<VerificationChannel, number> = {
  email: 24 * 60 * 60 * 1000,
  phone: 10 * 60 * 1000,
};

function generateToken(channel: VerificationChannel): string {
  if (channel === "phone") {
    return String(crypto.randomInt(0, 1_000_000)).padStart(6, "0");
  }
  return crypto.randomBytes(32).toString("hex");
}

function appBaseUrl(): string {
  return process.env.APP_BASE_URL || "http://localhost:3000";
}

// Provider-agnostic by construction (ADR-001's borrowed §1.4 seam pattern):
// this function knows *what* to send, the email/sms provider modules know
// *how*. Swapping SendGrid or Twilio for something else never touches this.
async function deliverVerification(channel: VerificationChannel, recipient: string, token: string): Promise<void> {
  if (channel === "email") {
    // Points at the API route directly (not a frontend confirmation page —
    // none exists yet, same as before Stage B; see README's manual-test
    // instructions for the current "copy the token from the server log" flow).
    const verifyUrl = `${appBaseUrl()}/api/auth/verify?token=${token}`;
    await getEmailProvider().send({
      to: recipient,
      subject: `Verify your ${BRAND_NAME} email`,
      text: `Verify your email: ${verifyUrl}\n\nThis link expires in 24 hours. If you didn't request this, ignore it.`,
    });
  } else {
    await getSmsProvider().send(
      recipient,
      `Your ${BRAND_NAME} verification code is ${token}. It expires in 10 minutes. Don't share it with anyone.`
    );
  }
}

// Pure DB write, deliberately separated from delivery — callers that need
// the token issued as part of a larger transaction (signupAdult does, so a
// crash here can't ever leave a user row committed with no way to prove the
// signup "worked") use this inside a prisma.$transaction; issueVerificationToken
// below is the everyday non-transactional entrypoint.
export async function createVerificationToken(
  tx: Prisma.TransactionClient,
  userId: string,
  channel: VerificationChannel
): Promise<string> {
  // 6-digit phone codes have a real (if small) collision chance against
  // other outstanding codes, unlike the 32-byte email token — retry on the
  // rare unique-constraint hit rather than letting it fail signup outright.
  const maxAttempts = channel === "phone" ? 5 : 1;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const token = generateToken(channel);
    try {
      await tx.verificationToken.create({
        data: { userId, channel, token, expiresAt: new Date(Date.now() + TTL_MS[channel]) },
      });
      return token;
    } catch (err) {
      const isUniqueViolation = err instanceof Prisma.PrismaClientKnownRequestError && err.code === "P2002";
      if (!isUniqueViolation || attempt === maxAttempts) throw err;
    }
  }
  // Unreachable — the loop above always returns or throws — but keeps
  // TypeScript satisfied that every path returns a string.
  throw new HttpError(500, "Could not generate a verification token");
}

// Issues a token AND attempts delivery, for callers outside a transaction
// (e.g. a future "resend code" endpoint). Delivery failure is swallowed
// here by design: losing an SMS/email must never fail an action that
// already committed to the database — a token that was never delivered is
// a UX gap (request a new one), not a data-integrity one.
export async function issueVerificationToken(
  userId: string,
  channel: VerificationChannel,
  recipient: string
): Promise<void> {
  const token = await createVerificationToken(prisma, userId, channel);
  try {
    await deliverVerification(channel, recipient, token);
  } catch (err) {
    logger.error({ err, userId, channel }, "Verification delivery failed");
  }
}

export { deliverVerification };

export async function consumeVerificationToken(token: string): Promise<{ channel: VerificationChannel }> {
  const row = await prisma.verificationToken.findUnique({ where: { token } });
  if (!row) throw new HttpError(400, "Invalid verification code or link");
  if (row.consumedAt) throw new HttpError(400, "This verification code or link has already been used");
  if (row.expiresAt < new Date()) throw new HttpError(400, "This verification code or link has expired");

  await prisma.$transaction([
    prisma.verificationToken.update({ where: { id: row.id }, data: { consumedAt: new Date() } }),
    prisma.user.update({
      where: { id: row.userId },
      data:
        row.channel === "email"
          ? { emailVerifiedAt: new Date() }
          : { phoneVerifiedAt: new Date() },
    }),
  ]);

  return { channel: row.channel };
}
