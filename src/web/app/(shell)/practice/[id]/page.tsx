"use client";

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type CardPlayPracticeState } from "@/lib/api";
import { useSession } from "@/lib/session";
import { DealTable, SeatLegend, StaticHand, pairOf, remainingHandAt, type DealTableView } from "../../learner-quiz/_shared";

type TrickPlay={seat:BridgeSeat;card:BridgeCard};
const flatten=(state:CardPlayPracticeState):TrickPlay[]=>[...(state.tricks||[]).flatMap(trick=>trick.cards),...(state.currentTrick||[])];

function CompletedPractice({state}:{state:CardPlayPracticeState}){
  const[index,setIndex]=useState(Math.max(0,(state.tricks?.length||1)-1));
  const tricks=state.tricks||[];const trick=tricks[index];
  const hands=state.hands as Record<BridgeSeat,BridgeCard[]>;
  const won=tricks.slice(0,index+1).reduce((score,item)=>{if(item.winner&&pairOf(item.winner)==="S")score.ns+=1;else if(item.winner)score.ew+=1;return score;},{ns:0,ew:0});
  const view:DealTableView={hands:{N:remainingHandAt(hands.N||[],tricks,index,"N"),S:remainingHandAt(hands.S||[],tricks,index,"S")},currentTrick:trick?.cards||[],remaining:{E:Math.max(0,12-index),W:Math.max(0,12-index)},activeSeat:null,winner:trick?.winner||null,centreLabel:trick?undefined:"Deal complete",nsWon:won.ns,ewWon:won.ew};
  const publicDummy=state.perspective==="guided_defence"&&trick?remainingHandAt(hands.W||[],tricks,index,"W"):null;
  return <><div className="phead"><span className="lab">Assigned practice complete</span><h1>{state.title}</h1><p className="sub">{state.outcomeFeedback}</p></div><div className="history-stats"><div className="stat-card"><span className="stat-value">{state.declarerTricksWon??0}</span><span className="stat-label">Declarer tricks</span></div><div className="stat-card"><span className="stat-value" style={{fontSize:"1rem"}}>{state.decisionPointStatus.replace("_"," ")}</span><span className="stat-label">Key decision</span></div></div>{trick&&<><div className="spread" style={{margin:"var(--s4) 0 var(--s2)"}}><h2>Replay trick {index+1} of {tricks.length}</h2><div className="btn-row"><button className="btn btn-q btn-sm" disabled={index===0} onClick={()=>setIndex(old=>old-1)}>← Previous</button><button className="btn btn-q btn-sm" disabled={index===tricks.length-1} onClick={()=>setIndex(old=>old+1)}>Next →</button></div></div>{publicDummy&&<section className="panel" style={{marginBottom:"var(--s3)"}}><div className="panel-b"><StaticHand cards={publicDummy} label="Public dummy · West"/></div></section>}<SeatLegend labels={state.seatLabels}/><DealTable view={view} seatLabels={state.seatLabels}/></>}<div className="btn-row" style={{marginTop:"var(--s4)"}}><Link className="btn btn-q" href="/my-lessons">Back to my lessons</Link><Link className="btn btn-p" href="/progress">Review my progress →</Link></div></>;
}

export default function PracticePage(){
  const{id}=useParams<{id:string}>();const router=useRouter();const{hasRole,loading}=useSession();const[state,setState]=useState<CardPlayPracticeState|null>(null);const[busy,setBusy]=useState(false);const[error,setError]=useState<unknown>(null);
  const load=useCallback(()=>api.cardPlayPractice(decodeURIComponent(id)).then(setState,setError),[id]);
  useEffect(()=>{if(!loading&&!hasRole("learner"))router.replace("/auth");},[hasRole,loading,router]);
  useEffect(()=>{if(hasRole("learner"))load();},[hasRole,load]);
  const legal=useMemo(()=>new Set(state?.legalCardKeys||[]),[state?.legalCardKeys]);
  if(!hasRole("learner"))return null;if(error)return <ErrorPanel error={error}/>;if(!state)return <p className="small dim">Loading your practice deal…</p>;
  if(state.status==="completed")return <CompletedPractice state={state}/>;
  async function start(){setBusy(true);setError(null);try{setState(await api.startCardPlayPractice(state!.assignmentId));}catch(reason){setError(reason);}finally{setBusy(false);}}
  async function play(seat:"N"|"S",card:BridgeCard){setBusy(true);setError(null);try{setState(await api.playCardPlayPractice(state!.assignmentId,seat,card));}catch(reason){setError(reason);}finally{setBusy(false);}}
  if(state.status==="assigned")return <><div className="phead"><span className="lab">Instructor-assigned decision deal</span><h1>{state.title}</h1><p className="sub">{state.instruction}</p></div><section className="panel"><div className="panel-b"><span className="badge badge-k">{state.contract}</span><h2 style={{marginTop:"var(--s3)"}}>{state.perspective==="guided_defence"?"Guide both defenders":"Play South and dummy"}</h2><p>{state.perspective==="guided_defence"?"You will control North and South as a teaching partnership. Dummy becomes visible after the opening lead; East and West then play automatically.":"Legal card play and defender turns use the same engine as placement."} This result contributes only to the assigned concept—not your placement level.</p><p className="small dim">Reviewed deal · {state.dealVersionId} · concept {state.conceptVersionId}</p><button className="btn btn-p" disabled={busy} onClick={start}>{busy?"Dealing…":"Start the deal →"}</button></div></section></>;
  const plays=flatten(state);const remaining=(seat:BridgeSeat)=>13-plays.filter(play=>play.seat===seat).length;const nsWon=(state.tricks||[]).filter(trick=>trick.winner&&pairOf(trick.winner)==="S").length;const ewWon=(state.tricks?.length||0)-nsWon;
  const view:DealTableView={hands:{N:state.hands?.N||[],S:state.hands?.S||[]},currentTrick:state.currentTrick||[],remaining:{E:remaining("E"),W:remaining("W")},activeSeat:state.turn||null,centreLabel:(state.currentTrick?.length||0)?undefined:`Trick ${(state.tricks?.length||0)+1}`,nsWon,ewWon};
  return <><div className="phead"><span className="lab">Assigned practice · {state.dealVersionId}</span><h1>{state.title}</h1><p className="sub">{state.instruction}</p></div><div className="deal-status"><span className="badge badge-k">{state.contract}</span><span className="small muted">N/S {nsWon} · E/W {ewWon} · {state.tricks?.length||0} of 13 tricks complete</span><span className="small"><b>{state.turn?`Your turn · ${state.seatLabels[state.turn]}`:"Automatic seats are playing"}</b></span></div>{state.exposedDummy&&<section className="panel" style={{marginBottom:"var(--s3)"}}><div className="panel-b"><StaticHand cards={state.exposedDummy.cards} label={state.seatLabels[state.exposedDummy.seat]}/></div></section>}<SeatLegend labels={state.seatLabels}/><DealTable view={view} onPlay={play} legalCardKeys={legal} busy={busy} seatLabels={state.seatLabels}/>{state.outcomeFeedback&&<div className={state.decisionPointStatus==="correct"?"note note-k":"note"} style={{marginTop:"var(--s3)"}}><h4>Decision feedback</h4><p className="small">{state.outcomeFeedback}</p></div>}<p className="small dim card-credit">This practice is separate from placement. Your instructor can interpret the decision in the context of your lesson.</p></>;
}
