import { get, post } from "./client";
import type { BridgeCard, DailyLanding, DailyPlayState, DailyResult } from "./types";

export const dailyApi = {
  daily: () => get<DailyLanding>("/daily"),
  startDaily: () => post<DailyPlayState>("/daily"),
  playDaily: (hand: "N" | "S", card: BridgeCard) => post<DailyPlayState>("/daily/play", { hand, card }),
  dailyResult: () => get<DailyResult>("/daily/result"),
};
