import { get, post } from "./client";
import type { BridgeCard, PlacementState } from "./types";

export const learnerQuizApi = {
  assessmentOverview: () => get<{ mode: string; title: string; description: string }>("/learner-quiz"),
  startAssessment: () => post<PlacementState>("/learner-quiz"),
  placementState: () => get<PlacementState>("/learner-quiz/deal"),
  playPlacementCard: (assessmentId: string, hand: "declarer" | "dummy", card: BridgeCard) => post<PlacementState>("/learner-quiz/play", { assessmentId, hand, card }),
};
