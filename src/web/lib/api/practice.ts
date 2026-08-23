import { get, post } from "./client";
import type { BridgeCard, CardPlayPracticeState } from "./types";

export const practiceApi={
  cardPlayPractice:(id:string)=>get<CardPlayPracticeState>(`/practice-assignments/${id}`),
  startCardPlayPractice:(id:string)=>post<CardPlayPracticeState>(`/practice-assignments/${id}`),
  playCardPlayPractice:(id:string,hand:"declarer"|"dummy",card:BridgeCard)=>post<CardPlayPracticeState>(`/practice-assignments/${id}/play`,{hand,card}),
};
