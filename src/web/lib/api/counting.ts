import { get, post } from "./client";
import type { CountingLanding, CountingSessionState } from "./types";

export const countingApi = {
  countingLanding: () => get<CountingLanding>("/counting"),
  startCountingSession: () => post<CountingSessionState>("/counting"),
  countingSession: (id: string) => get<CountingSessionState>(`/counting/${id}`),
  answerCountingQuestion: (id: string, value: number) =>
    post<CountingSessionState>(`/counting/${id}/answer`, { value }),
};
