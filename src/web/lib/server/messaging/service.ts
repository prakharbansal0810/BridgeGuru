import "server-only";
// Direct messaging between any two users — the mechanism for a learner/
// seeker and an offline instructor/host to agree on a meeting location
// before (or instead of) booking a fixed weekly slot. See the Message model
// comment in prisma/schema.prisma for why there's no separate Conversation
// table: a "thread" is just every Message between one pair of users,
// computed here rather than stored as its own row.
//
// Delivery model is deliberately poll-on-page-visit, not real-time — the
// inbox/thread pages re-fetch on load, the same way every other "live"
// looking view in this app (occurrence calendars, the admin verification
// queue) is a plain GET re-run on navigation, not a push. No
// WebSocket/SSE layer exists in this project and this is not the endpoint
// that should be the first to add one.
import { HttpError } from "../http";
import { prisma } from "../db";

export interface ThreadSummary {
  counterpartId: string;
  counterpartName: string;
  lastMessage: string;
  lastMessageAt: Date;
  lastMessageMine: boolean;
  unreadCount: number;
}

/**
 * Send a message to another user. Anyone signed in can message anyone else
 * — no prior booking or connection required (see the "Message" button on
 * public instructor/host profile pages) — this is intentionally more open
 * than the booking flow, since the whole point is letting two people agree
 * on a location *before* there's anything to book.
 * @throws HttpError 400 if the recipient is the sender themself.
 * @throws HttpError 404 if the recipient doesn't exist.
 */
export async function sendMessage(senderId: string, recipientId: string, body: string) {
  if (senderId === recipientId) throw new HttpError(400, "You can't message yourself");
  const recipient = await prisma.user.findUnique({ where: { id: recipientId }, select: { id: true } });
  if (!recipient) throw new HttpError(404, "Recipient not found");

  return prisma.message.create({ data: { senderId, recipientId, body } });
}

/**
 * Every thread (one per counterpart this user has ever exchanged a message
 * with), most recently active first — the inbox page's data source.
 *
 * Loads every message involving this user in one query and reduces it in
 * application code rather than a GROUP BY, the same "fine at this
 * project's scale, revisit only if it needs to query into it directly"
 * reasoning as the jsonb slots/rates/holidays fields (see
 * prisma/schema.prisma's Milestone 2 comment) — correct and simple beats a
 * cleverer SQL query for a messaging feature at this traffic level.
 */
export async function listThreads(userId: string): Promise<ThreadSummary[]> {
  const messages = await prisma.message.findMany({
    where: { OR: [{ senderId: userId }, { recipientId: userId }] },
    orderBy: { createdAt: "desc" },
  });
  if (!messages.length) return [];

  const counterpartIds = new Set<string>();
  for (const m of messages) counterpartIds.add(m.senderId === userId ? m.recipientId : m.senderId);

  const users = await prisma.user.findMany({
    where: { id: { in: [...counterpartIds] } },
    select: { id: true, displayName: true },
  });
  const nameById = new Map(users.map((u) => [u.id, u.displayName]));

  const threads = new Map<string, ThreadSummary>();
  for (const m of messages) {
    const counterpartId = m.senderId === userId ? m.recipientId : m.senderId;
    const mine = m.senderId === userId;
    let thread = threads.get(counterpartId);
    if (!thread) {
      // First time we see this counterpart is their most recent message
      // (messages are ordered newest-first), so this also seeds
      // lastMessage/lastMessageAt/lastMessageMine correctly in one pass.
      thread = {
        counterpartId,
        counterpartName: nameById.get(counterpartId) ?? "Deleted user",
        lastMessage: m.body,
        lastMessageAt: m.createdAt,
        lastMessageMine: mine,
        unreadCount: 0,
      };
      threads.set(counterpartId, thread);
    }
    if (!mine && m.readAt === null) thread.unreadCount++;
  }

  return [...threads.values()].sort((a, b) => b.lastMessageAt.getTime() - a.lastMessageAt.getTime());
}

/**
 * The full message history between this user and one counterpart, oldest
 * first (reading order) — and marks every unread message TO this user in
 * the thread as read as a side effect, the same "viewing it is what marks
 * it read" behavior an inbox is expected to have. No read receipt is ever
 * shown back to the sender; readAt exists purely to compute the unread
 * badge in listThreads.
 * @throws HttpError 404 if counterpartId doesn't name a real user — a
 *   thread with no messages yet still needs a valid name to show as the
 *   page heading, so this is checked even though it doesn't gate reading
 *   an existing (non-empty) thread.
 */
export async function getThread(userId: string, counterpartId: string) {
  const counterpart = await prisma.user.findUnique({ where: { id: counterpartId }, select: { displayName: true } });
  if (!counterpart) throw new HttpError(404, "User not found");

  const messages = await prisma.message.findMany({
    where: {
      OR: [
        { senderId: userId, recipientId: counterpartId },
        { senderId: counterpartId, recipientId: userId },
      ],
    },
    orderBy: { createdAt: "asc" },
  });

  await prisma.message.updateMany({
    where: { senderId: counterpartId, recipientId: userId, readAt: null },
    data: { readAt: new Date() },
  });

  return { counterpartName: counterpart.displayName, messages };
}

/** Total unread messages across every thread — the nav badge count. */
export async function getUnreadCount(userId: string): Promise<number> {
  return prisma.message.count({ where: { recipientId: userId, readAt: null } });
}
