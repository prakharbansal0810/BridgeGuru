import { get, post } from "./client";
import type { DirectMessage, MessageThread } from "./types";

export const messagesApi = {
  sendMessage: (recipientId: string, body: string) =>
    post<{ message: DirectMessage }>("/messages", { recipientId, body }).then((r) => r.message),
  proposeMeeting: (recipientId: string, location: string, date: string, time: string) =>
    post<{ message: DirectMessage }>("/messages/propose-meeting", { recipientId, location, date, time }).then(
      (r) => r.message
    ),
  listThreads: () => get<{ threads: MessageThread[] }>("/messages/threads").then((r) => r.threads),
  getThread: (counterpartId: string) =>
    get<{ counterpartName: string; messages: DirectMessage[] }>(
      `/messages/threads/${encodeURIComponent(counterpartId)}`
    ),
  unreadCount: () => get<{ count: number }>("/messages/unread-count").then((r) => r.count),
  reportUser: (reportedId: string, reason: string) =>
    post<{ report: { id: string } }>("/messages/report", { reportedId, reason }).then((r) => r.report),
};
