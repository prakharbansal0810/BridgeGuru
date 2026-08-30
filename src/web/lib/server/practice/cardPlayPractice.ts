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
import { skeletonsForTheme, decisionPhrase, generateRatedDeal, driveToDecision, ddBestCard, skeletonByVersion } from "../bridge/dealGen";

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
const SUIT_GLYPH:Record<string,string>={S:"♠",H:"♥",D:"♦",C:"♣"};
const RANK_TEXT:Record<number,string>={14:"A",13:"K",12:"Q",11:"J",10:"10"};
const cardText=(c:{suit:string;rank:number}):string=>`${SUIT_GLYPH[c.suit]}${RANK_TEXT[c.rank]??c.rank}`;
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
  const generatedDrill = (row.origin === "self_drill" || row.origin === "coach_drill") && row.dealVersionId.startsWith("gen:");
  const selfDrillTheme = generatedDrill
    ? skeletonByVersion(row.dealVersionId.split(":")[1])?.themeSlug ?? null
    : null;
  const common={assignmentId:row.id,status:row.status,origin:row.origin,selfDrillTheme,coachNote:row.coachNote??null,title:row.title,instruction:row.instruction,conceptVersionId:row.conceptVersionId,dealVersionId:row.dealVersionId,bothSidesVersionId,contract:`${deal.contract.level}${deal.contract.strain} by ${seatName[deal.contract.declarer]}`,decisionPointStatus:row.decisionPointStatus,journey:journeyState(row),instructorReview,...view};
  if (row.status === "assigned") return {
    ...common,outcomeFeedback:null,
  };
  const state = restoreState(deal, row.playLog as unknown as TrickCard[]);
  const completed = row.status === "completed";

  // Guided one-decision drill: report the double-dummy truth about the card the
  // learner chose. The pre-play and the tail are both double-dummy, so the one
  // sub-optimal N/S play in the analysis (if any) is the decision.
  let drillDecision: null | { cardPlayed: string; betterCards: string; tricksLost: number; optimal: boolean } = null;
  let guidedFeedback: string | null = null;
  if (selfDrillTheme && completed) {
    const analysis = row.dealAnalysis ? (row.dealAnalysis as unknown as DealAnalysis) : null;
    const slip = analysis?.plays.find((p) => !p.wasOptimal) ?? null;
    if (slip) {
      drillDecision = {
        cardPlayed: cardText(slip.cardPlayed),
        betterCards: slip.betterCards.map(cardText).join(" / "),
        tricksLost: slip.tricksLost,
        optimal: false,
      };
      guidedFeedback = `You played ${drillDecision.cardPlayed}. ${drillDecision.betterCards} kept ${slip.tricksLost} more trick${slip.tricksLost === 1 ? "" : "s"} — that is the decision this drill trains.`;
    } else {
      drillDecision = { cardPlayed: "", betterCards: "", tricksLost: 0, optimal: true };
      guidedFeedback = `Best card. ${row.declarerTricksWon ?? ""} tricks — the double-dummy maximum from that position. Try a fresh hand to keep it sharp.`;
    }
  }

  return {
    ...common,turn:completed?null:state.turn,
    hands:completed?deal.hands:{N:state.remainingHands.N,S:state.remainingHands.S},tricks:state.tricks,currentTrick:state.currentTrick,
    exposedDummy:!completed&&view.perspective==="guided_defence"&&(row.playLog as unknown as TrickCard[]).length?{seat:deal.dummy,cards:state.remainingHands[deal.dummy]}:undefined,
    legalCardKeys:!completed&&(state.turn==="N"||state.turn==="S")?legalMoves(state.remainingHands[state.turn],state.currentTrick).map(cardKey):[],
    declarerTricksWon:row.declarerTricksWon,
    outcomeFeedback:guidedFeedback ?? outcomeFeedback(deal.decisionPoint,row.decisionPointStatus as DecisionStatus),
    drillDecision,
    completedAt:row.completedAt,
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
/**
 * Build a generated guided drill row for `themeSlug`. Shared by the learner's
 * own self-drills and by an instructor sending one from the cockpit — the only
 * difference is `origin` / `instructorId` / `coachNote`.
 */
async function createGeneratedDrill(
  learnerId: string,
  themeSlug: string,
  band: { min: number; max: number },
  opts: { origin: "self_drill" | "coach_drill"; instructorId?: string; coachNote?: string },
): Promise<{ assignmentId: string }> {
  const skeletons = skeletonsForTheme(themeSlug).filter(
    (s) => (s.learnerSeat === "S" || s.learnerSeat === "N") && (s.contract.declarer === "N" || s.contract.declarer === "S"),
  );
  if (skeletons.length === 0) throw new HttpError(404, "No generated declarer drill for that weakness yet");

  let h = 2166136261;
  for (const ch of `${learnerId}:${themeSlug}`) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
  const baseSeed = (h >>> 0) % 100000;
  const firstSkeleton = (baseSeed >>> 3) % skeletons.length;

  let guided: Awaited<ReturnType<typeof driveToDecision>> = null;
  let skeleton = skeletons[firstSkeleton];
  let dealData!: Deal;
  let dealVersionId = `gen:${skeleton.versionId}:${baseSeed}`;
  let bandLabel = "medium";
  for (let attempt = 0; attempt < 6; attempt++) {
    skeleton = skeletons[(firstSkeleton + Math.floor(attempt / 3)) % skeletons.length];
    const rated = await generateRatedDeal(skeleton, baseSeed + (attempt % 3) * 1000, { targetScore: band, maxSeeds: 10 });
    dealData = rated.deal;
    dealVersionId = `gen:${skeleton.versionId}:${rated.seed}`;
    bandLabel = rated.difficulty.band;
    guided = await driveToDecision(rated.deal, skeleton);
    if (guided) break;
  }
  const seatName2 = skeleton.learnerSeat === "N" ? "North" : "South";
  const dealJson = dealData as unknown as Prisma.InputJsonValue;

  // Replace an earlier unfinished drill of this exact hand + origin; keep
  // completed ones (they feed the improvement engine).
  await prisma.cardPlayPracticeAssignment.deleteMany({
    where: { learnerId, dealVersionId, origin: opts.origin, status: { in: ["assigned", "in_progress"] } },
  });
  const row = await prisma.cardPlayPracticeAssignment.create({
    data: {
      origin: opts.origin,
      instructorId: opts.instructorId ?? null,
      coachNote: opts.coachNote?.trim() || null,
      learnerId,
      dealVersionId,
      title: skeleton.title,
      instruction: guided
        ? `You are ${guided.tricksSoFar} trick${guided.tricksSoFar === 1 ? "" : "s"} in, sitting ${seatName2}. The rest of the table has played the best line. Your decision: ${decisionPhrase(skeleton)}. Play one card.`
        : `A fresh hand built for this weakness (${bandLabel}). Sitting ${seatName2}, practise ${decisionPhrase(skeleton)}.`,
      dealData: dealJson,
      ...(guided
        ? {
            status: "in_progress" as const,
            playLog: guided.playLog as unknown as Prisma.InputJsonValue,
            currentTurn: guided.decisionSeat,
            startedAt: new Date(),
          }
        : {}),
    },
  });
  return { assignmentId: row.id };
}

export function startSelfDrill(
  learnerId: string,
  themeSlug: string,
  band: { min: number; max: number } = { min: 2, max: 4 },
): Promise<{ assignmentId: string }> {
  return createGeneratedDrill(learnerId, themeSlug, band, { origin: "self_drill" });
}

/** An instructor sends a targeted drill (+ optional note) for a student's weakness. */
export function assignCoachDrill(
  instructorId: string,
  learnerId: string,
  themeSlug: string,
  note: string | undefined,
  band: { min: number; max: number } = { min: 2, max: 4 },
): Promise<{ assignmentId: string }> {
  return createGeneratedDrill(learnerId, themeSlug, band, { origin: "coach_drill", instructorId, coachNote: note });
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
  const preLog = row.playLog as unknown as TrickCard[];
  const state = restoreState(deal, preLog);
  const seat:Seat = hand === "dummy"||hand==="N" ? "N" : "S";
  const guidedDrill = row.origin === "self_drill" || row.origin === "coach_drill";
  const decisionTrickNumber = guidedDrill ? Math.floor(preLog.length / 4) + 1 : null;
  try { applyPlay(state,deal,seat,card); } catch (error) { if (error instanceof IllegalPlayError) throw new HttpError(400,error.message); throw error; }
  if (guidedDrill) {
    // Guided one-decision drill: the learner has made the call — play the rest
    // of the hand out double-dummy so they see exactly what it cost.
    while (!isHandComplete(state)) applyPlay(state, deal, state.turn, await ddBestCard(deal, state));
  } else {
    while (!isHandComplete(state)&&(state.turn==="E"||state.turn==="W")) applyPlay(state,deal,state.turn,chooseAutomatedCard(state.turn,deal,state));
  }
  const complete = isHandComplete(state);
  // A guided drill's verdict is the double-dummy truth about the one decision
  // card, not the rule-of-thumb evaluateDecisionPoint (which can disagree).
  let decision = evaluateDecisionPoint(deal,state.tricks,complete);
  let guidedAnalysis: DealAnalysis | null = null;
  if (guidedDrill && complete) {
    guidedAnalysis = await analyzeDeal(deal, state.tricks);
    const decisionPlay = guidedAnalysis.plays.find((p) => p.trickNumber === decisionTrickNumber && p.seat === seat);
    decision = decisionPlay ? (decisionPlay.wasOptimal ? "correct" : "incorrect") : decision;
  }
  const declarerIsNS=deal.contract.declarer==="N"||deal.contract.declarer==="S";
  const declarerTricksWon = complete ? state.tricks.filter((trick) => !!trick.winner&&((trick.winner==="N"||trick.winner==="S")===declarerIsNS)).length : null;
  const saved=await prisma.cardPlayPracticeAssignment.updateMany({where:{id:row.id,learnerId,status:"in_progress",updatedAt:row.updatedAt},data:{playLog:flatten(state) as unknown as Prisma.InputJsonValue,currentTurn:complete?null:state.turn,decisionPointStatus:decision,declarerTricksWon,status:complete?"completed":"in_progress",completedAt:complete?new Date():null,...(guidedAnalysis?{dealAnalysis:guidedAnalysis as unknown as Prisma.InputJsonValue}:{})}});
  if(saved.count!==1)throw new HttpError(409,"This practice decision was already recorded");
  return getCardPlayPractice(learnerId,assignmentId);
}
