"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { api, type AuctionCall, type BiddingEvaluation, type BiddingPracticeItem, type BiddingSystemSummary, type BridgeSeat, type BridgeSuit } from "@/lib/api";
import { useSession } from "@/lib/session";

const SUITS: Array<{key:BridgeSuit;symbol:string}> = [{key:"S",symbol:"♠"},{key:"H",symbol:"♥"},{key:"D",symbol:"♦"},{key:"C",symbol:"♣"}];
const STRAINS: Array<{key:"C"|"D"|"H"|"S"|"NT";label:string}> = [{key:"C",label:"♣"},{key:"D",label:"♦"},{key:"H",label:"♥"},{key:"S",label:"♠"},{key:"NT",label:"NT"}];
const SEATS: BridgeSeat[] = ["N","E","S","W"];
function key(call:AuctionCall){return call.type==="pass"?"P":call.type==="double"?"X":call.type==="redouble"?"XX":`${call.level}${call.strain}`;}
function label(call:AuctionCall){if(call.type==="pass")return "Pass";if(call.type==="double")return "Double";if(call.type==="redouble")return "Redouble";return `${call.level}${STRAINS.find(item=>item.key===call.strain)?.label}`;}

function Auction({item}:{item:BiddingPracticeItem}){
  const rows=[];let row:Partial<Record<BridgeSeat,AuctionCall>>={};
  for(const entry of item.auction.calls){row[entry.seat]=entry.call;if(entry.seat==="W"){rows.push(row);row={};}}
  if(Object.keys(row).length)rows.push(row);
  return <div className="auction-grid"><div className="auction-head">{SEATS.map(seat=><b key={seat}>{seat}{item.auction.dealer===seat?" · dealer":""}</b>)}</div>{rows.length?rows.map((round,index)=><div className="auction-row" key={index}>{SEATS.map(seat=><span key={seat}>{round[seat]?label(round[seat]!):"—"}</span>)}</div>):<p className="small dim">You are dealer. The auction starts with you.</p>}</div>;
}

function BiddingBox({item,busy,onCall}:{item:BiddingPracticeItem;busy:boolean;onCall:(call:AuctionCall)=>void}){
  const legal=useMemo(()=>new Set(item.legalCallKeys),[item.legalCallKeys]);
  return <div className="bidding-box" aria-label="Bidding box"><div className="bid-special">{([{type:"pass"},{type:"double"},{type:"redouble"}] as AuctionCall[]).map(call=><button key={key(call)} disabled={busy||!legal.has(key(call))} onClick={()=>onCall(call)}>{label(call)}</button>)}</div><div className="bid-contracts"><span />{STRAINS.map(strain=><b className={strain.key==="H"||strain.key==="D"?"red-suit":""} key={strain.key}>{strain.label}</b>)}{([1,2,3,4,5,6,7] as const).flatMap(level=>[<strong key={`l${level}`}>{level}</strong>,...STRAINS.map(strain=>{const call:AuctionCall={type:"bid",level,strain:strain.key};return <button className={strain.key==="H"||strain.key==="D"?"red-suit":""} key={key(call)} disabled={busy||!legal.has(key(call))} onClick={()=>onCall(call)}>{level}{strain.label}</button>;})])}</div></div>;
}

export default function BiddingPracticePage(){
  const router=useRouter();const{hasRole,loading}=useSession();const[items,setItems]=useState<BiddingPracticeItem[]>([]);const[system,setSystem]=useState<BiddingSystemSummary|null>(null);const[index,setIndex]=useState(0);const[result,setResult]=useState<BiddingEvaluation|null>(null);const[busy,setBusy]=useState(false);const[error,setError]=useState<string|null>(null);
  useEffect(()=>{if(!loading&&!hasRole("learner"))router.replace("/auth");},[loading,hasRole,router]);
  useEffect(()=>{if(hasRole("learner"))api.biddingPractice().then(response=>{setItems(response.items);setSystem(response.system);}).catch(reason=>setError(reason instanceof Error?reason.message:"Unable to load bidding practice."));},[hasRole]);
  const item=items[index];
  async function choose(call:AuctionCall){if(!item||result)return;setBusy(true);setError(null);try{setResult(await api.submitBiddingCall(item.versionId,call));}catch(reason){setError(reason instanceof Error?reason.message:"Unable to record that call.");}finally{setBusy(false);}}
  function next(){setResult(null);setError(null);setIndex(old=>(old+1)%items.length);}
  if(!hasRole("learner"))return null;if(error&&!item)return <div className="note"><h4>Bidding practice unavailable</h4><p>{error}</p></div>;if(!item||!system)return <p className="small dim">Preparing the bidding box…</p>;
  return <><div className="phead"><span className="lab">Bidding practice · {system.versionId}</span><h1>Think in partnership before the cards are played</h1><p className="sub">{system.summary}</p></div><div className="bidding-layout"><main className="panel"><div className="panel-b"><div className="spread"><span className="badge">{index+1} of {items.length} · {item.level}</span><span className="small dim">{item.title}</span></div><Auction item={item}/><div className="bridge-hand"><span className="lab">Your hand · {item.learnerSeat}</span>{SUITS.map(suit=><div className={suit.key==="H"||suit.key==="D"?"red-suit":""} key={suit.key}><b>{suit.symbol}</b><span>{item.hand[suit.key]||"—"}</span></div>)}</div><h2>{item.prompt}</h2>{!result&&<BiddingBox item={item} busy={busy} onCall={choose}/>} {error&&<p className="feedback">{error}</p>}{result&&<div className={result.result==="review"?"note":"note note-k"}><span className="lab">{result.result==="preferred"?"Preferred pilot call":result.result==="acceptable"?"Accepted alternative":"Review this decision"}</span><h3>{label(result.preferredCall)}</h3><p>{result.feedback}</p><button className="btn btn-p" onClick={next}>Next bidding decision →</button></div>}</div></main><aside className="note"><h4>{system.name}</h4><p className="small">{system.disclaimer}</p><p className="small dim">Reviewed source · {item.conceptVersionId}</p></aside></div></>;
}
