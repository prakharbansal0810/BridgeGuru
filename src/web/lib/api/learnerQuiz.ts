import { get, post } from "./client";
import type { BridgeCard, DealAnalysis, PlacementState } from "./types";

export const learnerQuizApi = {
  assessmentOverview: () => get<{ mode: string; title: string; description: string }>("/learner-quiz"),
  startAssessment: () => post<PlacementState>("/learner-quiz"),
  placementState: () => get<PlacementState>("/learner-quiz/deal"),
  playPlacementCard: (assessmentId: string, hand: "declarer" | "dummy", card: BridgeCard) => post<PlacementState>("/learner-quiz/play", { assessmentId, hand, card }),
  // A real double-dummy solve, not instant like the rest of this API —
  // see analysis.ts's own comment. Only ever meaningful once the current
  // assessment is completed.
  dealAnalysis: () => get<DealAnalysis>("/learner-quiz/analysis"),
};
