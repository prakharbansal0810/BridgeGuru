import "server-only";

import type { CardPlayPracticeAssignment, Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { chooseDefenseCard } from "../bridge/defenseBot";
import { evaluateDecisionPoint } from "../bridge/decisionPoint";
import { cardKey, type Card, type Deal, type Seat, type TrickCard } from "../bridge/types";

function restoreState(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const play of playLog) applyPlay(state, deal, play.seat, play.card);
  return state;
}

function flatten(state: PlayState): TrickCard[] {
  return [...state.tricks.flatMap((trick) => trick.cards), ...state.currentTrick];
}

function outcomeFeedback(status: string) {
  if (status === "correct") return "You preserved the finesse position and took the key decision in the intended direction.";
  if (status === "incorrect") return "Review the direction of the finesse: keep the ace available and lead toward the unsupported queen.";
  if (status === "not_reached") return "The key finesse was not reached. Replay the deal and form the suit plan before using entries.";
  return null;
}

function toPublicState(row: CardPlayPracticeAssignment) {
  const deal = row.dealData as unknown as Deal;
  if (row.status === "assigned") return {
    assignmentId:row.id,status:row.status,title:row.title,instruction:row.instruction,conceptVersionId:row.conceptVersionId,dealVersionId:row.dealVersionId,
    contract:`${deal.contract.level}${deal.contract.strain} by South`,decisionPointStatus:row.decisionPointStatus,outcomeFeedback:null,
  };
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const completed = row.status === "completed";
  return {
    assignmentId:row.id,status:row.status,title:row.title,instruction:row.instruction,conceptVersionId:row.conceptVersionId,dealVersionId:row.dealVersionId,
    contract:`${deal.contract.level}${deal.contract.strain} by South`,turn:completed?null:state.turn,
    hands:completed?deal.hands:{N:state.remainingHands.N,S:state.remainingHands.S},tricks:state.tricks,currentTrick:state.currentTrick,
    legalCardKeys:!completed&&(state.turn==="N"||state.turn==="S")?legalMoves(state.remainingHands[state.turn],state.currentTrick).map(cardKey):[],
    decisionPointStatus:row.decisionPointStatus,declarerTricksWon:row.declarerTricksWon,outcomeFeedback:outcomeFeedback(row.decisionPointStatus),completedAt:row.completedAt,
  };
}

async function ownedAssignment(learnerId:string, assignmentId:string) {
  const row = await prisma.cardPlayPracticeAssignment.findFirst({ where:{id:assignmentId,learnerId} });
  if (!row) throw new HttpError(404,"Practice assignment not found");
  return row;
}

export async function getCardPlayPractice(learnerId:string, assignmentId:string) {
  return toPublicState(await ownedAssignment(learnerId,assignmentId));
}

export async function startCardPlayPractice(learnerId:string, assignmentId:string) {
  const row = await ownedAssignment(learnerId,assignmentId);
  if (row.status !== "assigned") return toPublicState(row);
  const deal = row.dealData as unknown as Deal;
  const state = initPlayState(deal);
  applyPlay(state,deal,"W",chooseDefenseCard("W",deal,state));
  const claimed = await prisma.cardPlayPracticeAssignment.updateMany({ where:{id:row.id,learnerId,status:"assigned"},data:{status:"in_progress",playLog:flatten(state) as unknown as Prisma.InputJsonValue,currentTurn:state.turn,startedAt:new Date()} });
  if (claimed.count !== 1) return getCardPlayPractice(learnerId,assignmentId);
  return getCardPlayPractice(learnerId,assignmentId);
}

export async function playCardPlayPractice(learnerId:string, assignmentId:string, hand:"declarer"|"dummy", card:Card) {
  const row = await ownedAssignment(learnerId,assignmentId);
  if (row.status !== "in_progress") throw new HttpError(409,"This practice deal is not accepting cards");
  const deal = row.dealData as unknown as Deal;
  const state = restoreState(deal,row.playLog as unknown as TrickCard[]);
  const seat:Seat = hand === "dummy" ? "N" : "S";
  try { applyPlay(state,deal,seat,card); } catch (error) { if (error instanceof IllegalPlayError) throw new HttpError(400,error.message); throw error; }
  while (!isHandComplete(state)&&(state.turn==="E"||state.turn==="W")) applyPlay(state,deal,state.turn,chooseDefenseCard(state.turn,deal,state));
  const complete = isHandComplete(state);
  const decision = evaluateDecisionPoint(deal,state.tricks,complete);
  const declarerTricksWon = complete ? state.tricks.filter((trick) => trick.winner === "N" || trick.winner === "S").length : null;
  const saved=await prisma.cardPlayPracticeAssignment.updateMany({where:{id:row.id,learnerId,status:"in_progress",updatedAt:row.updatedAt},data:{playLog:flatten(state) as unknown as Prisma.InputJsonValue,currentTurn:complete?null:state.turn,decisionPointStatus:decision,declarerTricksWon,status:complete?"completed":"in_progress",completedAt:complete?new Date():null}});
  if(saved.count!==1)throw new HttpError(409,"This practice decision was already recorded");
  return getCardPlayPractice(learnerId,assignmentId);
}
