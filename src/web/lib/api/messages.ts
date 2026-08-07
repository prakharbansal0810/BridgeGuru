import { get, post } from "./client";
import type { DirectMessage, MessageThread } from "./types";

export const messagesApi = {
  sendMessage: (recipientId: string, body: string) =>
    post<{ message: DirectMessage }>("/messages", { recipientId, body }).then((r) => r.message),
  listThreads: () => get<{ threads: MessageThread[] }>("/messages/threads").then((r) => r.threads),
  getThread: (counterpartId: string) =>
    get<{ counterpartName: string; messages: DirectMessage[] }>(
      `/messages/threads/${encodeURIComponent(counterpartId)}`
    ),
  unreadCount: () => get<{ count: number }>("/messages/unread-count").then((r) => r.count),
};
