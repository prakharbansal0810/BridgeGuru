import "server-only";

import type { Prisma } from "@prisma/client";
import { prisma } from "../db";
import { HttpError } from "../http";
import { applyPlay, IllegalPlayError, initPlayState, isHandComplete, legalMoves, type PlayState } from "../bridge/playEngine";
import { chooseAutomatedCard } from "../bridge/defenseBot";
import { analyzeDeal, type DealAnalysis } from "../bridge/analysis";
import { evaluateDecisionPoint, type DecisionStatus } from "../bridge/decisionPoint";
import { cardKey, type Card, type Deal, type DecisionPoint, type Seat, type TrickCard } from "../bridge/types";
import { evaluateBiddingCall, getPublicBiddingItem, gradeBiddingCall } from "../bidding/service";
import { PILOT_BIDDING_SYSTEM } from "../bidding/items";
import { journeyContractComparison, practiceJourneyByVersion } from "../content/practiceJourneys";
import { practiceDealByVersion } from "../content/practiceDeals";
import type { AuctionCall } from "../bridge/auction";
import { skeletonsForTheme, decisionPhrase, generateRatedDeal } from "../bridge/dealGen";

type PracticeRow=Prisma.CardPlayPracticeAssignmentGetPayload<{include:{biddingAttempt:true;instructorReview:true}}>;

function restoreState(deal: Deal, playLog: TrickCard[]): PlayState {
  const state = initPlayState(deal);
  for (const play of playLog) applyPlay(state, deal, play.seat, play.card);
  return state;
}

function flatten(state: PlayState): TrickCard[] {
  return [...state.tricks.flatMap((trick) => trick.cards), ...state.currentTrick];
}

function outcomeFeedback(point:DecisionPoint,status:DecisionStatus) {
  const messages:Record<DecisionPoint["type"],Record<Exclude<DecisionStatus,"pending">,string>>={
    finesse:{correct:"You preserved the finesse position and took the key decision in the intended direction.",incorrect:"Review the direction of the finesse: keep the ace available and lead toward the unsupported queen.",not_reached:"The key finesse was not reached. Replay the deal and form the suit plan before using entries."},
    follow_suit:{correct:"You identified the suit led and followed it legally from the guided hand.",incorrect:"Review the opening lead and identify every card in that suit before considering another suit.",not_reached:"The following-suit decision was not reached in this play-through."},
    establish_suit:{correct:"Your first lead from the declaring side began developing the planned long-suit source of tricks.",incorrect:"Recount the immediate winners and identify which long suit must be established before the defenders gain control.",not_reached:"The declaring side did not reach its planned suit-development decision."},
    defensive_signal:{correct:"South's lead and North's high attitude card communicated the reviewed encouraging message.",incorrect:"Review both partnership decisions: the opening lead and North's agreed high-card encouragement after dummy appears.",not_reached:"The guided defensive signal was not reached in this play-through."},
    opening_lead:{correct:"That is the reviewed opening lead — you attacked from the right holding before seeing dummy.",incorrect:"Review the opening-lead rules: top of a touching sequence, otherwise fourth-highest of your longest, strongest suit.",not_reached:"The opening lead was not recorded for this play-through."},
  };
  if(status!=="pending")return messages[point.type][status];
  return null;
}

const seatName:Record<Seat,string>={N:"North",E:"East",S:"South",W:"West"};
function presentation(deal:Deal){
  const guided=deal.decisionPoint.type==="defensive_signal"||deal.decisionPoint.type==="opening_lead";
  return{
    perspective:guided?"guided_defence" as const:"declarer" as const,
    seatLabels:guided
      ?{N:"North · You (defender)",E:"East · Declarer",S:"South · You (opening leader)",W:"West · Dummy"}
      :{N:"North · Dummy",E:"East · Defender",S:"South · Declarer",W:"West · Defender"},
  };
}

function journeyState(row:PracticeRow){
  if(!row.journeyVersionId||!row.biddingItemVersionId)return undefined;
  const journey=practiceJourneyByVersion(row.journeyVersionId);
  if(!journey||journey.biddingItemVersionId!==row.biddingItemVersionId||journey.dealVersionId!==row.dealVersionId)throw new Error(`Invalid pinned practice journey ${row.journeyVersionId}`);
  if(!row.biddingAttempt)return{stage:"bidding" as const,versionId:journey.versionId,title:journey.title,objective:journey.objective,transitionInstruction:journey.transitionInstruction,system:PILOT_BIDDING_SYSTEM,item:getPublicBiddingItem(row.biddingItemVersionId),evaluation:null};
  const selectedCall=row.biddingAttempt.selectedCall as unknown as AuctionCall;
  const graded=gradeBiddingCall(row.biddingItemVersionId,selectedCall);
  return{stage:row.status==="completed"?"complete" as const:"card_play" as const,versionId:journey.versionId,title:journey.title,objective:journey.objective,transitionInstruction:journey.transitionInstruction,system:PILOT_BIDDING_SYSTEM,item:getPublicBiddingItem(row.biddingItemVersionId),evaluation:{attemptId:row.biddingAttempt.id,result:graded.result,selectedCall,preferredCall:graded.item.preferredCall,feedback:graded.feedback,misconception:graded.item.misconception,systemVersionId:row.biddingAttempt.systemVersionId,...journeyContractComparison(journey.versionId,selectedCall)}};
}

function toPublicState(row: PracticeRow) {
  const deal = row.dealData as unknown as Deal;
  const view=presentation(deal);
  const instructorReview=row.instructorReview?{status:row.instructorReview.status,learnerFeedback:row.instructorReview.learnerFeedback,updatedAt:row.instructorReview.updatedAt}:null;
  const bothSidesVersionId=practiceDealByVersion(row.dealVersionId)?.bothSidesOf??null;
  const common={assignmentId:row.id,status:row.status,origin:row.origin,title:row.title,instruction:row.instruction,conceptVersionId:row.conceptVersionId,dealVersionId:row.dealVersionId,bothSidesVersionId,contract:`${deal.contract.level}${deal.contract.strain} by ${seatName[deal.contract.declarer]}`,decisionPointStatus:row.decisionPointStatus,journey:journeyState(row),instructorReview,...view};
  if (row.status === "assigned") return {
    ...common,outcomeFeedback:null,
  };
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const completed = row.status === "completed";
  return {
    ...common,turn:completed?null:state.turn,
    hands:completed?deal.hands:{N:state.remainingHands.N,S:state.remainingHands.S},tricks:state.tricks,currentTrick:state.currentTrick,
    exposedDummy:!completed&&view.perspective==="guided_defence"&&(row.playLog as unknown as TrickCard[]).length?{seat:deal.dummy,cards:state.remainingHands[deal.dummy]}:undefined,
    legalCardKeys:!completed&&(state.turn==="N"||state.turn==="S")?legalMoves(state.remainingHands[state.turn],state.currentTrick).map(cardKey):[],
    declarerTricksWon:row.declarerTricksWon,outcomeFeedback:outcomeFeedback(deal.decisionPoint,row.decisionPointStatus as DecisionStatus),completedAt:row.completedAt,
  };
}

async function ownedAssignment(learnerId:string, assignmentId:string) {
  const row = await prisma.cardPlayPracticeAssignment.findFirst({ where:{id:assignmentId,learnerId},include:{biddingAttempt:true,instructorReview:true} });
  if (!row) throw new HttpError(404,"Practice assignment not found");
  return row;
}

export async function getInstructorPracticeReview(instructorId:string,assignmentId:string){
  const row=await prisma.cardPlayPracticeAssignment.findFirst({where:{id:assignmentId,instructorId},include:{biddingAttempt:true,instructorReview:true,learner:{select:{displayName:true}},lessonAssignment:{select:{occurrenceDate:true,lessonRevision:{select:{revisionNumber:true,lessonDraft:{select:{title:true}}}}}}}});
  if(!row)throw new HttpError(404,"Practice assignment not found");
  if(!row.lessonAssignment)throw new HttpError(404,"Practice assignment not found"); // self-drills have no instructor lesson
  return{learnerName:row.learner.displayName,occurrenceDate:row.lessonAssignment.occurrenceDate,lessonTitle:row.lessonAssignment.lessonRevision.lessonDraft.title,lessonRevisionNumber:row.lessonAssignment.lessonRevision.revisionNumber,practice:toPublicState(row),review:row.instructorReview?{id:row.instructorReview.id,status:row.instructorReview.status,privateNote:row.instructorReview.privateNote,learnerFeedback:row.instructorReview.learnerFeedback,createdAt:row.instructorReview.createdAt,updatedAt:row.instructorReview.updatedAt}:null};
}

export async function saveInstructorPracticeReview(instructorId:string,assignmentId:string,input:{status:"reviewed"|"follow_up";privateNote?:string;learnerFeedback?:string}){
  const assignment=await prisma.cardPlayPracticeAssignment.findFirst({where:{id:assignmentId,instructorId},select:{id:true,status:true}});
  if(!assignment)throw new HttpError(404,"Practice assignment not found");
  if(assignment.status!=="completed")throw new HttpError(409,"Complete practice can be reviewed after the learner finishes the deal");
  await prisma.instructorPracticeReview.upsert({where:{practiceAssignmentId:assignment.id},create:{practiceAssignmentId:assignment.id,status:input.status,privateNote:input.privateNote?.trim()||"",learnerFeedback:input.learnerFeedback?.trim()||""},update:{status:input.status,privateNote:input.privateNote?.trim()||"",learnerFeedback:input.learnerFeedback?.trim()||""}});
  return getInstructorPracticeReview(instructorId,assignmentId);
}

export async function getCardPlayPractice(learnerId:string, assignmentId:string) {
  return toPublicState(await ownedAssignment(learnerId,assignmentId));
}

/**
 * The completed practice deal's trick-by-trick double-dummy analysis of the
 * learner's own play (the N/S seats — declarer + dummy on a declarer deal,
 * both defenders on a guided-defence deal). Computed on first request (a
 * real multi-second solve, see analysis.ts) and cached on the row, exactly
 * like PlacementAssessment.dealAnalysis. Consumed by the improvement engine.
 */
export async function getPracticeDealAnalysis(learnerId:string, assignmentId:string): Promise<DealAnalysis> {
  const row = await ownedAssignment(learnerId, assignmentId);
  if (row.status !== "completed") throw new HttpError(409, "This practice deal isn't finished yet");
  if (row.dealAnalysis) return row.dealAnalysis as unknown as DealAnalysis;
  const deal = row.dealData as unknown as Deal;
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const analysis = await analyzeDeal(deal, state.tricks);
  await prisma.cardPlayPracticeAssignment.update({ where: { id: row.id }, data: { dealAnalysis: analysis as unknown as Prisma.InputJsonValue } });
  return analysis;
}

/**
 * Create a self-serve declarer drill from the deal-generation engine for a
 * named weakness (a skeleton whose learner sits N/S). Deterministic per
 * learner + theme, so a retry gives the same hand until the weakness shifts.
 * Returns the new assignment id; the /practice/[id] player takes it from there.
 */
export async function startSelfDrill(
  learnerId: string,
  themeSlug: string,
  band: { min: number; max: number } = { min: 2, max: 4 },
): Promise<{ assignmentId: string }> {
  const skeleton = skeletonsForTheme(themeSlug).find(
    (s) => (s.learnerSeat === "S" || s.learnerSeat === "N") && (s.contract.declarer === "N" || s.contract.declarer === "S"),
  );
  if (!skeleton) throw new HttpError(404, "No generated declarer drill for that weakness yet");

  let h = 2166136261;
  for (const ch of `${learnerId}:${themeSlug}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const seed = (h >>> 0) % 100000;
  const rated = await generateRatedDeal(skeleton, seed, { targetScore: band, maxSeeds: 12 });
  const dealVersionId = `gen:${skeleton.versionId}:${rated.seed}`;

  // Replace any earlier unfinished self-drill of this exact hand; keep completed
  // ones (they feed the improvement engine).
  await prisma.cardPlayPracticeAssignment.deleteMany({
    where: { learnerId, dealVersionId, origin: "self_drill", status: { in: ["assigned", "in_progress"] } },
  });
  const row = await prisma.cardPlayPracticeAssignment.create({
    data: {
      origin: "self_drill",
      learnerId,
      dealVersionId,
      title: skeleton.title,
      instruction: `A fresh hand built for this weakness (${rated.difficulty.band}). Sitting ${skeleton.learnerSeat === "N" ? "North" : "South"}, practise ${decisionPhrase(skeleton)}.`,
      dealData: rated.deal as unknown as Prisma.InputJsonValue,
    },
  });
  return { assignmentId: row.id };
}

export async function startCardPlayPractice(learnerId:string, assignmentId:string) {
  const row = await ownedAssignment(learnerId,assignmentId);
  if (row.status !== "assigned") return toPublicState(row);
  if(row.journeyVersionId&&!row.biddingAttempt)throw new HttpError(409,"Complete the auction decision before starting card play");
  const deal = row.dealData as unknown as Deal;
  const state = initPlayState(deal);
  while(!isHandComplete(state)&&(state.turn==="E"||state.turn==="W"))applyPlay(state,deal,state.turn,chooseAutomatedCard(state.turn,deal,state));
  const claimed = await prisma.cardPlayPracticeAssignment.updateMany({ where:{id:row.id,learnerId,status:"assigned"},data:{status:"in_progress",playLog:flatten(state) as unknown as Prisma.InputJsonValue,currentTurn:state.turn,startedAt:new Date()} });
  if (claimed.count !== 1) return getCardPlayPractice(learnerId,assignmentId);
  return getCardPlayPractice(learnerId,assignmentId);
}

export async function submitCardPlayPracticeBid(learnerId:string,assignmentId:string,call:AuctionCall){
  const row=await ownedAssignment(learnerId,assignmentId);
  if(!row.journeyVersionId||!row.biddingItemVersionId)throw new HttpError(409,"This practice assignment does not include an auction decision");
  if(row.status!=="assigned")throw new HttpError(409,"The auction stage is already closed");
  if(row.biddingAttempt)return toPublicState(row);
  journeyState(row); // Validate the pinned catalogue composition before persisting evidence.
  try{
    await evaluateBiddingCall(learnerId,row.biddingItemVersionId,call,"lesson",row.id);
  }catch(error){
    const raced=await prisma.biddingAttempt.findUnique({where:{practiceAssignmentId:row.id}});
    if(!raced)throw error;
  }
  return getCardPlayPractice(learnerId,assignmentId);
}

export async function playCardPlayPractice(learnerId:string, assignmentId:string, hand:"declarer"|"dummy"|"N"|"S", card:Card) {
  const row = await ownedAssignment(learnerId,assignmentId);
  if (row.status !== "in_progress") throw new HttpError(409,"This practice deal is not accepting cards");
  const deal = row.dealData as unknown as Deal;
  const state = restoreState(deal,row.playLog as unknown as TrickCard[]);
  const seat:Seat = hand === "dummy"||hand==="N" ? "N" : "S";
  try { applyPlay(state,deal,seat,card); } catch (error) { if (error instanceof IllegalPlayError) throw new HttpError(400,error.message); throw error; }
  while (!isHandComplete(state)&&(state.turn==="E"||state.turn==="W")) applyPlay(state,deal,state.turn,chooseAutomatedCard(state.turn,deal,state));
  const complete = isHandComplete(state);
  const decision = evaluateDecisionPoint(deal,state.tricks,complete);
  const declarerIsNS=deal.contract.declarer==="N"||deal.contract.declarer==="S";
  const declarerTricksWon = complete ? state.tricks.filter((trick) => !!trick.winner&&((trick.winner==="N"||trick.winner==="S")===declarerIsNS)).length : null;
  const saved=await prisma.cardPlayPracticeAssignment.updateMany({where:{id:row.id,learnerId,status:"in_progress",updatedAt:row.updatedAt},data:{playLog:flatten(state) as unknown as Prisma.InputJsonValue,currentTurn:complete?null:state.turn,decisionPointStatus:decision,declarerTricksWon,status:complete?"completed":"in_progress",completedAt:complete?new Date():null}});
  if(saved.count!==1)throw new HttpError(409,"This practice decision was already recorded");
  return getCardPlayPractice(learnerId,assignmentId);
}
