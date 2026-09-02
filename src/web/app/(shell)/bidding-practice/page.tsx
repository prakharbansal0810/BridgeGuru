"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { api, type AuctionCall, type BiddingEvaluation, type BiddingPracticeItem, type BiddingSystemSummary } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";
import { BiddingBox, BiddingTable, biddingCallLabel } from "./_shared";

// How long after a call the learner can take it back cleanly — the row is
// deleted so their next call is graded fresh. Matches the server's own
// (looser) window in undoBiddingAttempt.
const UNDO_SECONDS = 5;

export default function BiddingPracticePage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [items, setItems] = useState<BiddingPracticeItem[]>([]);
  const [system, setSystem] = useState<BiddingSystemSummary | null>(null);
  const [index, setIndex] = useState(0);
  const [result, setResult] = useState<BiddingEvaluation | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [undoLeft, setUndoLeft] = useState(0);

  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [loading, isSignedIn, router]);
  useEffect(() => {
    if (hasRole("learner")) api.biddingPractice().then((response) => { setItems(response.items); setSystem(response.system); }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load bidding practice."));
  }, [hasRole]);

  const item = items[index];

  // Count the undo window down; it vanishes at zero.
  useEffect(() => {
    if (undoLeft <= 0) return;
    const t = setTimeout(() => setUndoLeft((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [undoLeft]);

  const choose = useCallback(async (call: AuctionCall) => {
    if (!item || busy) return;
    setBusy(true);
    setError(null);
    try {
      const evaluation = await api.submitBiddingCall(item.versionId, call);
      setResult(evaluation);
      setUndoLeft(evaluation.retry ? 0 : UNDO_SECONDS);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to record that call.");
    } finally {
      setBusy(false);
    }
  }, [item, busy]);

  const undo = useCallback(async () => {
    if (!result) return;
    setBusy(true);
    try {
      await api.undoBiddingAttempt(result.attemptId);
      setResult(null);
      setUndoLeft(0);
      setError(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Couldn't undo that call.");
    } finally {
      setBusy(false);
    }
  }, [result]);

  const next = useCallback(() => {
    setResult(null);
    setUndoLeft(0);
    setError(null);
    setIndex((old) => (old + 1) % items.length);
  }, [items.length]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Bidding practice" />;
  if (error && !item) return <div className="note"><h4>Bidding practice unavailable</h4><p>{error}</p></div>;
  if (!item || !system) return <p className="small dim">Preparing the bidding box…</p>;

  const resultLabel = result?.result === "preferred" ? "Preferred pilot call" : result?.result === "acceptable" ? "Accepted alternative" : "Review this decision";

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
          turnSeat={item.learnerSeat}
          meta={`${index + 1} of ${items.length} · ${item.level} · ${item.title}`}
        >
          <h2>{item.prompt}</h2>
          <BiddingBox item={item} busy={busy} onCall={choose} />
          {error && <p className="feedback">{error}</p>}
          {result && <div className={result.result === "review" ? "note" : "note note-k"}>
            <span className="lab">{resultLabel}{result.retry ? " · retry, not counted" : ""}</span>
            <h3>{biddingCallLabel(result.preferredCall)}</h3>
            <p>{result.feedback}</p>
            {!result.retry && (
              <p className="small dim">Bid again to compare — retries aren&rsquo;t counted toward your progress.</p>
            )}
            <div className="btn-row">
              {undoLeft > 0 && (
                <button className="btn btn-q" disabled={busy} onClick={undo}>Undo ({undoLeft})</button>
              )}
              <button className="btn btn-p" onClick={next}>Next bidding decision →</button>
            </div>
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
