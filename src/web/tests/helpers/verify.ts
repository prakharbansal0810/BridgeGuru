import { prisma } from "@/lib/server/db";
import { request } from "./testRequest";

/**
 * Marks an account's email (or phone) as verified by consuming its real,
 * already-issued verification token/code — the same path a user takes by
 * clicking the emailed link or entering the texted code (see
 * app/api/auth/verify/route.ts). Test files whose flows are gated by
 * assertVerified (lib/server/session.ts — apply, book, message; see
 * tests/verificationGate.test.ts for the gate's own coverage) call this
 * right after signup so the rest of the file can test what it actually
 * means to test, not verification itself.
 */
export async function verifyEmail(email: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const row = await prisma.verificationToken.findFirstOrThrow({
    where: { userId: user.id, channel: "email", consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  const res = await request().get("/auth/verify").query({ token: row.token });
  if (res.status !== 200) {
    throw new Error(`verifyEmail(${email}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}

export async function verifyPhone(phone: string): Promise<void> {
  const user = await prisma.user.findUniqueOrThrow({ where: { phone } });
  const row = await prisma.verificationToken.findFirstOrThrow({
    where: { userId: user.id, channel: "phone", consumedAt: null },
    orderBy: { createdAt: "desc" },
  });
  const res = await request().get("/auth/verify").query({ token: row.token });
  if (res.status !== 200) {
    throw new Error(`verifyPhone(${phone}) failed: ${res.status} ${JSON.stringify(res.body)}`);
  }
}
