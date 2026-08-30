import { get, post } from "./client";
import type { BridgeCard, RushLanding, RushMode, RushState } from "./types";

export const rushApi = {
  rushLanding: () => get<RushLanding>("/rush"),
  startRush: (mode: RushMode) => post<RushState>("/rush", { mode }),
  rushState: (id: string) => get<RushState>(`/rush/${id}`),
  answerRush: (id: string, card: BridgeCard) => post<RushState>(`/rush/${id}/answer`, { card }),
  finishRush: (id: string) => post<RushState>(`/rush/${id}/finish`, {}),
};
