import { get, post } from "./client";
import type { BridgeCard, RushLanding, RushMode, RushState } from "./types";

export const rushApi = {
  rushLanding: () => get<RushLanding>("/rush"),
  startRush: (mode: RushMode) => post<RushState>("/rush", { mode }),
  rushState: (id: string) => get<RushState>(`/rush/${id}`),
  /** Play one card, or — timer hit zero — pass `null` to end the deal right there. */
  playRushCard: (id: string, card: BridgeCard | null) => post<RushState>(`/rush/${id}/play`, { card }),
  nextRushDeal: (id: string) => post<RushState>(`/rush/${id}/next`, {}),
  finishRush: (id: string) => post<RushState>(`/rush/${id}/finish`, {}),
};
