import { get, patch, post } from "./client";
import type { BridgeCard, BridgeSeat, CardPlayPracticeState, InstructorPracticeReviewDetail } from "./types";

export const practiceApi={
  cardPlayPractice:(id:string)=>get<CardPlayPracticeState>(`/practice-assignments/${id}`),
  startCardPlayPractice:(id:string)=>post<CardPlayPracticeState>(`/practice-assignments/${id}`),
  startSelfDrill:(theme:string,band?:{min:number;max:number})=>post<{assignmentId:string}>(`/practice-assignments/self-drill`,{theme,band}),
  submitCardPlayPracticeBid:(id:string,call:import("./types").AuctionCall)=>post<CardPlayPracticeState>(`/practice-assignments/${id}/bid`,{call}),
  playCardPlayPractice:(id:string,seat:Extract<BridgeSeat,"N"|"S">,card:BridgeCard)=>post<CardPlayPracticeState>(`/practice-assignments/${id}/play`,{seat,card}),
  instructorPracticeReview:(id:string)=>get<InstructorPracticeReviewDetail>(`/instructor-lessons/practice-assignments/${id}/review`),
  saveInstructorPracticeReview:(id:string,input:{status:"reviewed"|"follow_up";privateNote:string;learnerFeedback:string})=>patch<InstructorPracticeReviewDetail>(`/instructor-lessons/practice-assignments/${id}/review`,input),
};
