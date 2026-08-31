"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api, type AuctionCall, type BiddingEvaluation, type BiddingPracticeItem, type BiddingSystemSummary } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BiddingBox, BiddingTable, biddingCallLabel } from "./_shared";

export default function BiddingPracticePage(){
  const router=useRouter();const{hasRole,loading}=useSession();const[items,setItems]=useState<BiddingPracticeItem[]>([]);const[system,setSystem]=useState<BiddingSystemSummary|null>(null);const[index,setIndex]=useState(0);const[result,setResult]=useState<BiddingEvaluation|null>(null);const[busy,setBusy]=useState(false);const[error,setError]=useState<string|null>(null);
  useEffect(()=>{if(!loading&&!hasRole("learner"))router.replace("/auth");},[loading,hasRole,router]);
  useEffect(()=>{if(hasRole("learner"))api.biddingPractice().then(response=>{setItems(response.items);setSystem(response.system);}).catch(reason=>setError(reason instanceof Error?reason.message:"Unable to load bidding practice."));},[hasRole]);
  const item=items[index];
  async function choose(call:AuctionCall){if(!item||result)return;setBusy(true);setError(null);try{setResult(await api.submitBiddingCall(item.versionId,call));}catch(reason){setError(reason instanceof Error?reason.message:"Unable to record that call.");}finally{setBusy(false);}}
  function next(){setResult(null);setError(null);setIndex(old=>(old+1)%items.length);}
  if(!hasRole("learner"))return null;if(error&&!item)return <div className="note"><h4>Bidding practice unavailable</h4><p>{error}</p></div>;if(!item||!system)return <p className="small dim">Preparing the bidding box…</p>;
  return <>
    <div className="phead">
      <span className="lab">Bidding practice · {system.versionId}</span>
      <h1>Think in partnership before the cards are played</h1>
      <p className="sub">{system.summary}</p>
      <p className="small" style={{ marginTop: "var(--s2)" }}><b>Single decisions</b> &nbsp;·&nbsp; <Link href="/bidding-practice/auction">Full auctions →</Link></p>
    </div>
    <div className="bidding-layout">
      <main>
        <BiddingTable
          learnerSeat={item.learnerSeat}
          dealer={item.auction.dealer}
          vulnerability={item.auction.vulnerability}
          auction={item.auction.calls.map((c) => ({ seat: c.seat, label: biddingCallLabel(c.call) }))}
          hand={item.hand}
          turnSeat={result ? null : item.learnerSeat}
          meta={`${index + 1} of ${items.length} · ${item.level} · ${item.title}`}
        >
          <h2>{item.prompt}</h2>
          {!result && <BiddingBox item={item} busy={busy} onCall={choose} />}
          {error && <p className="feedback">{error}</p>}
          {result && <div className={result.result === "review" ? "note" : "note note-k"}>
            <span className="lab">{result.result === "preferred" ? "Preferred pilot call" : result.result === "acceptable" ? "Accepted alternative" : "Review this decision"}</span>
            <h3>{biddingCallLabel(result.preferredCall)}</h3>
            <p>{result.feedback}</p>
            <button className="btn btn-p" onClick={next}>Next bidding decision →</button>
          </div>}
        </BiddingTable>
      </main>
      <aside className="note">
        <h4>{system.name}</h4>
        <p className="small">{system.disclaimer}</p>
        <p className="small dim">Reviewed source · {item.conceptVersionId}</p>
      </aside>
    </div>
  </>;
}
