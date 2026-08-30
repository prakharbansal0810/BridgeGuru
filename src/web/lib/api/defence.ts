import { get, post } from "./client";
import type { BridgeCard, DefenceDealSummary, DefenceRunState, GeneratedDefenceDrillSummary } from "./types";

export const defenceApi = {
  defenceDeals: () =>
    get<{ deals: DefenceDealSummary[]; generated: GeneratedDefenceDrillSummary[] }>("/defence"),
  defenceAttempt: (attemptId: string) => get<DefenceRunState>(`/defence/${attemptId}`),
  startDefenceDeal: (dealVersionId: string) => post<DefenceRunState>("/defence", { dealVersionId }),
  startGeneratedDefenceDeal: (theme: string, band?: { min: number; max: number }) =>
    post<DefenceRunState>("/defence/generate", { theme, band }),
  playDefenceCard: (attemptId: string, card: BridgeCard) =>
    post<DefenceRunState>(`/defence/${attemptId}/play`, { card }),
};
