import { get, post } from "./client";
import type { BridgeCard, BridgeSeat, DailyDealAnalysis, DailyLanding, DailyPlayState, DailyResult, GuestDailyState } from "./types";

type PlayLog = { seat: BridgeSeat; card: BridgeCard }[];

export const dailyApi = {
  daily: () => get<DailyLanding>("/daily"),
  startDaily: () => post<DailyPlayState>("/daily"),
  playDaily: (hand: "N" | "S", card: BridgeCard) => post<DailyPlayState>("/daily/play", { hand, card }),
  dailyResult: () => get<DailyResult>("/daily/result"),
  dailyAnalysis: () => get<DailyDealAnalysis>("/daily/analysis"),
  // logged-out "try it"
  guestDaily: () => get<{ date: string; contract: string; parTricks: number; state: GuestDailyState }>("/daily/public"),
  playGuestDaily: (playLog: PlayLog, hand: "N" | "S", card: BridgeCard) =>
    post<GuestDailyState>("/daily/public/play", { playLog, hand, card }),
};
