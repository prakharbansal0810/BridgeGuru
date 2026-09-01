import { get, post } from "./client";
import type { AuctionCall, BridgeCard, DealAnalysis, PastAssessmentSummary, PlacementRetryState, PlacementState, RetryMove } from "./types";

export const learnerQuizApi = {
  assessmentOverview: () => get<{ mode: string; title: string; description: string }>("/learner-quiz"),
  startAssessment: () => post<PlacementState>("/learner-quiz"),
  placementState: () => get<PlacementState>("/learner-quiz/deal"),
  submitPlacementBid: (assessmentId: string, itemVersionId: string, call: AuctionCall) => post<PlacementState>("/learner-quiz/bid", { assessmentId, itemVersionId, call }),
  playPlacementCard: (assessmentId: string, hand: "declarer" | "dummy", card: BridgeCard) => post<PlacementState>("/learner-quiz/play", { assessmentId, hand, card }),
  // A real double-dummy solve, not instant like the rest of this API —
  // see analysis.ts's own comment. Only ever meaningful once the current
  // assessment is completed.
  dealAnalysis: () => get<DealAnalysis>("/learner-quiz/analysis"),
  // Past-assessment history — revisiting a completed board without
  // retaking the assessment (see learnerQuiz/service.ts's listPastAssessments).
  history: () => get<{ assessments: PastAssessmentSummary[] }>("/learner-quiz/history"),
  historyResult: (id: string) => get<PlacementState>(`/learner-quiz/history/${id}`),
  historyAnalysis: (id: string) => get<DealAnalysis>(`/learner-quiz/history/${id}/analysis`),
  // Decision Lab "Rewind & Retry": rewind a completed deal to `fromTrick` and
  // replay the learner's N/S cards from there. Stateless — pass the full,
  // growing `moves` list every call. A retry that finishes the hand comes
  // back with a fresh double-dummy score to compare against the original.
  retryFromTrick: (assessmentId: string, fromTrick: number, moves: RetryMove[]) =>
    post<PlacementRetryState>("/learner-quiz/retry", { assessmentId, fromTrick, moves }),
};
