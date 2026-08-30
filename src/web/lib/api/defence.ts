import { get, post } from "./client";
import type { BridgeCard, DefenceDealSummary, DefenceRunState } from "./types";

export const defenceApi = {
  defenceDeals: () => get<{ deals: DefenceDealSummary[] }>("/defence"),
  defenceAttempt: (attemptId: string) => get<DefenceRunState>(`/defence/${attemptId}`),
  startDefenceDeal: (dealVersionId: string) => post<DefenceRunState>("/defence", { dealVersionId }),
  playDefenceCard: (attemptId: string, card: BridgeCard) =>
    post<DefenceRunState>(`/defence/${attemptId}/play`, { card }),
};
