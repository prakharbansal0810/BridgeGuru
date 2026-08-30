import "server-only";
import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { partnershipLimiter } from "../rateLimit";
import { SYSTEM_CARD, systemCardByKey } from "./systemCard";

// A partnership as a first-class object: invite → accept → a shared system card
// that quizzes each partner separately and flags where they don't actually
// agree. Pair-first; a Team model can group these later.

type CardEntry = { inviterChoice?: number; partnerChoice?: number; agreedChoice?: number };
type SystemCardData = Record<string, CardEntry>;

const ACTIVE = ["pending", "active"] as const;

export interface PartnershipView {
  id: string;
  status: "pending" | "active" | "declined" | "ended";
  role: "inviter" | "partner";
  me: { id: string; name: string };
  them: { id: string; name: string };
  /** True when I sent the invite and it's still pending. */
  awaitingTheirReply: boolean;
  /** True when they invited me and I haven't replied. */
  awaitingMyReply: boolean;
  cardRevision: number;
  card: Array<{
    key: string;
    topic: string;
    question: string;
    options: string[];
    mine: number | null;
    theirs: number | null;
    agreed: number | null;
    state: "agreed" | "split" | "incomplete";
  }>;
  summary: { agreed: number; split: number; incomplete: number; total: number };
}

type Row = Prisma.PartnershipGetPayload<{ include: { inviter: { select: { id: true; displayName: true } }; partner: { select: { id: true; displayName: true } } } }>;

function view(row: Row, userId: string): PartnershipView {
  const iAmInviter = row.inviterId === userId;
  const data = (row.systemCard ?? {}) as SystemCardData;
  const me = iAmInviter ? row.inviter : row.partner;
  const them = iAmInviter ? row.partner : row.inviter;

  const card = SYSTEM_CARD.map((a) => {
    const e = data[a.key] ?? {};
    const mine = (iAmInviter ? e.inviterChoice : e.partnerChoice) ?? null;
    const theirs = (iAmInviter ? e.partnerChoice : e.inviterChoice) ?? null;
    const agreed = e.agreedChoice ?? null;
    const state: "agreed" | "split" | "incomplete" =
      mine === null || theirs === null ? "incomplete" : mine === theirs ? "agreed" : "split";
    return { key: a.key, topic: a.topic, question: a.question, options: [...a.options], mine, theirs, agreed, state };
  });

  return {
    id: row.id,
    status: row.status as PartnershipView["status"],
    role: iAmInviter ? "inviter" : "partner",
    me: { id: me.id, name: me.displayName },
    them: { id: them.id, name: them.displayName },
    awaitingTheirReply: row.status === "pending" && iAmInviter,
    awaitingMyReply: row.status === "pending" && !iAmInviter,
    cardRevision: row.cardRevision,
    card,
    summary: {
      agreed: card.filter((c) => c.state === "agreed").length,
      split: card.filter((c) => c.state === "split").length,
      incomplete: card.filter((c) => c.state === "incomplete").length,
      total: card.length,
    },
  };
}

const withMembers = { include: { inviter: { select: { id: true, displayName: true } }, partner: { select: { id: true, displayName: true } } } } as const;

async function currentRow(userId: string): Promise<Row | null> {
  return prisma.partnership.findFirst({
    where: { status: { in: [...ACTIVE] }, OR: [{ inviterId: userId }, { partnerId: userId }] },
    orderBy: { createdAt: "desc" },
    ...withMembers,
  });
}

export async function getMyPartnership(userId: string): Promise<PartnershipView | null> {
  const row = await currentRow(userId);
  return row ? view(row, userId) : null;
}

export async function invitePartner(userId: string, identifier: string): Promise<PartnershipView> {
  if (!partnershipLimiter.check(userId).allowed) throw new HttpError(429, "Too many partnership actions — try again shortly.");
  const id = identifier.trim().toLowerCase();
  if (!id) throw new HttpError(400, "Enter your partner's email or username");

  if (await currentRow(userId)) throw new HttpError(409, "End your current partnership before starting another");

  const target = await prisma.user.findFirst({
    where: { OR: [{ email: id }, { username: id }] },
    select: { id: true, displayName: true },
  });
  if (!target) throw new HttpError(404, "No BridgeGuru account with that email or username");
  if (target.id === userId) throw new HttpError(400, "You can't partner yourself");
  if (await currentRow(target.id)) throw new HttpError(409, `${target.displayName} is already in a partnership`);

  const row = await prisma.partnership.create({ data: { inviterId: userId, partnerId: target.id }, ...withMembers });
  return view(row, userId);
}

export async function respondToInvite(userId: string, id: string, accept: boolean): Promise<PartnershipView | null> {
  if (!partnershipLimiter.check(userId).allowed) throw new HttpError(429, "Too many partnership actions — try again shortly.");
  const row = await prisma.partnership.findFirst({ where: { id, partnerId: userId, status: "pending" }, ...withMembers });
  if (!row) throw new HttpError(404, "No pending invitation to respond to");
  if (accept && (await currentRow(userId)) && (await currentRow(userId))!.id !== id) {
    throw new HttpError(409, "End your current partnership first");
  }
  const updated = await prisma.partnership.update({
    where: { id: row.id },
    data: { status: accept ? "active" : "declined" },
    ...withMembers,
  });
  return updated.status === "active" ? view(updated, userId) : null;
}

export async function endPartnership(userId: string, id: string): Promise<void> {
  const row = await prisma.partnership.findFirst({
    where: { id, status: { in: [...ACTIVE] }, OR: [{ inviterId: userId }, { partnerId: userId }] },
  });
  if (!row) throw new HttpError(404, "Partnership not found");
  await prisma.partnership.update({ where: { id: row.id }, data: { status: "ended" } });
}

export async function setAgreement(
  userId: string,
  key: string,
  input: { myChoice?: number | null; agreedChoice?: number | null },
): Promise<PartnershipView> {
  if (!partnershipLimiter.check(userId).allowed) throw new HttpError(429, "Too many partnership actions — try again shortly.");
  const agreement = systemCardByKey(key);
  if (!agreement) throw new HttpError(404, "Unknown agreement");
  const valid = (n: number | null | undefined) => n === null || n === undefined || (Number.isInteger(n) && n >= 0 && n < agreement.options.length);
  if (!valid(input.myChoice) || !valid(input.agreedChoice)) throw new HttpError(400, "Choice out of range");

  const row = await prisma.partnership.findFirst({
    where: { status: "active", OR: [{ inviterId: userId }, { partnerId: userId }] },
    ...withMembers,
  });
  if (!row) throw new HttpError(404, "You have no active partnership");

  const iAmInviter = row.inviterId === userId;
  const data = { ...((row.systemCard ?? {}) as SystemCardData) };
  const entry: CardEntry = { ...(data[key] ?? {}) };
  if ("myChoice" in input) {
    if (input.myChoice === null) delete entry[iAmInviter ? "inviterChoice" : "partnerChoice"];
    else entry[iAmInviter ? "inviterChoice" : "partnerChoice"] = input.myChoice!;
  }
  if ("agreedChoice" in input) {
    if (input.agreedChoice === null) delete entry.agreedChoice;
    else entry.agreedChoice = input.agreedChoice!;
  }
  data[key] = entry;

  const updated = await prisma.partnership.update({
    where: { id: row.id },
    data: { systemCard: data as unknown as Prisma.InputJsonValue, cardRevision: { increment: 1 }, cardUpdatedById: userId },
    ...withMembers,
  });
  return view(updated, userId);
}
