import { get, post } from "./client";
import type {
  BothSidesState,
  BridgeCard,
  DefenceDealSummary,
  DefenceRunState,
  DefenceRungSummary,
  GeneratedDefenceDrillSummary,
} from "./types";

type PlayLog = { seat: import("./types").BridgeSeat; card: BridgeCard }[];

export const defenceApi = {
  defenceDeals: () =>
    get<{ deals: DefenceDealSummary[]; rungs: DefenceRungSummary[]; generated: GeneratedDefenceDrillSummary[] }>("/defence"),
  defenceAttempt: (attemptId: string) => get<DefenceRunState>(`/defence/${attemptId}`),
  startDefenceDeal: (dealVersionId: string) => post<DefenceRunState>("/defence", { dealVersionId }),
  startGeneratedDefenceDeal: (theme: string, band?: { min: number; max: number }) =>
    post<DefenceRunState>("/defence/generate", { theme, band }),
  playDefenceCard: (attemptId: string, card: BridgeCard) =>
    post<DefenceRunState>(`/defence/${attemptId}/play`, { card }),
  // Both-Sides: replay a defended deal from declarer's chair.
  startBothSides: (dealVersionId: string) => post<BothSidesState>("/defence/both-sides", { dealVersionId }),
  playBothSides: (dealVersionId: string, playLog: PlayLog, hand: "declarer" | "dummy", card: BridgeCard) =>
    post<BothSidesState>("/defence/both-sides/play", { dealVersionId, playLog, hand, card }),
};
