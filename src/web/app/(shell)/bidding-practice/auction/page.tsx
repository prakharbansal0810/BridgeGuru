"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  api, type AuctionCall, type AuctionDrillRunResult, type AuctionDrillSummary,
  type BiddingSystemSummary, type BridgeSeat,
} from "@/lib/api";
import { useSession } from "@/lib/session";
import { BIDDING_SUITS, biddingCallKey, biddingCallLabel, holdingLabel } from "../_shared";

const SEATS: BridgeSeat[] = ["N", "E", "S", "W"];
const STRAINS: Array<{ key: "C" | "D" | "H" | "S" | "NT"; label: string }> = [
  { key: "C", label: "♣" }, { key: "D", label: "♦" }, { key: "H", label: "♥" }, { key: "S", label: "♠" }, { key: "NT", label: "NT" },
];

function RunningAuction({ run }: { run: AuctionDrillRunResult }) {
  const rows: Array<Partial<Record<BridgeSeat, string>>> = [];
  let row: Partial<Record<BridgeSeat, string>> = {};
  for (const entry of run.auction) {
    row[entry.seat] = entry.call;
    if (entry.seat === "W") { rows.push(row); row = {}; }
  }
  if (Object.keys(row).length) rows.push(row);
  return (
    <div className="auction-grid">
      <div className="auction-head">
        {SEATS.map((seat) => (
          <b key={seat}>{seat}{run.dealer === seat ? " · dealer" : ""}{run.learnerSeat === seat ? " · you" : ""}</b>
        ))}
      </div>
      {rows.length
        ? rows.map((round, index) => (
            <div className="auction-row" key={index}>
              {SEATS.map((seat) => <span key={seat}>{round[seat] ?? "—"}</span>)}
            </div>
          ))
        : <p className="small dim">The auction starts with the dealer.</p>}
    </div>
  );
}

function DrillBiddingBox({ legalCallKeys, busy, onCall }: { legalCallKeys: string[]; busy: boolean; onCall: (call: AuctionCall) => void }) {
  const legal = useMemo(() => new Set(legalCallKeys), [legalCallKeys]);
  const special: AuctionCall[] = [{ type: "pass" }, { type: "double" }, { type: "redouble" }];
  return (
    <div className="bidding-box" aria-label="Bidding box">
      <div className="bid-special">
        {special.map((call) => (
          <button key={biddingCallKey(call)} disabled={busy || !legal.has(biddingCallKey(call))} onClick={() => onCall(call)}>
            {biddingCallLabel(call)}
          </button>
        ))}
      </div>
      <div className="bid-contracts">
        <span />
        {STRAINS.map((strain) => (
          <b className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"} key={strain.key}>{strain.label}</b>
        ))}
        {([1, 2, 3, 4, 5, 6, 7] as const).flatMap((level) => [
          <strong key={`l${level}`}>{level}</strong>,
          ...STRAINS.map((strain) => {
            const call: AuctionCall = { type: "bid", level, strain: strain.key };
            return (
              <button
                className={strain.key === "H" || strain.key === "D" ? "red-suit" : "black-suit"}
                key={biddingCallKey(call)}
                disabled={busy || !legal.has(biddingCallKey(call))}
                onClick={() => onCall(call)}
              >
                {level}{strain.label}
              </button>
            );
          }),
        ])}
      </div>
    </div>
  );
}

const RESULT_LABEL: Record<"preferred" | "acceptable" | "review", string> = {
  preferred: "Preferred", acceptable: "Acceptable", review: "Review",
};

export default function AuctionDrillsPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [system, setSystem] = useState<BiddingSystemSummary | null>(null);
  const [drills, setDrills] = useState<AuctionDrillSummary[]>([]);
  const [active, setActive] = useState<AuctionDrillSummary | null>(null);
  const [calls, setCalls] = useState<AuctionCall[]>([]);
  const [run, setRun] = useState<AuctionDrillRunResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => { if (!loading && !hasRole("learner")) router.replace("/auth"); }, [loading, hasRole, router]);
  useEffect(() => {
    if (!hasRole("learner")) return;
    api.auctionDrills()
      .then((response) => { setSystem(response.system); setDrills(response.drills); })
      .catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load auction drills."));
  }, [hasRole]);

  const playCalls = useCallback(async (drill: AuctionDrillSummary, nextCalls: AuctionCall[]) => {
    setBusy(true);
    setError(null);
    try {
      const result = await api.runAuctionDrill(drill.versionId, nextCalls);
      setRun(result);
      setCalls(nextCalls);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Unable to run that auction.");
    } finally {
      setBusy(false);
    }
  }, []);

  function start(drill: AuctionDrillSummary) {
    setActive(drill);
    setRun(null);
    setCalls([]);
    void playCalls(drill, []);
  }
  function choose(call: AuctionCall) {
    if (!active || busy || run?.status === "complete") return;
    void playCalls(active, [...calls, call]);
  }
  function restart() { if (active) start(active); }
  function pickAnother() { setActive(null); setRun(null); setCalls([]); setError(null); }

  if (!hasRole("learner")) return null;
  if (error && !system) return <div className="note"><h4>Auction drills unavailable</h4><p>{error}</p></div>;
  if (!system) return <p className="small dim">Loading the bidding box…</p>;

  return (
    <>
      <div className="phead">
        <span className="lab">Auction drills · {system.versionId}</span>
        <h1>Bid a whole auction, not just one call</h1>
        <p className="sub">
          You take one seat and bid every round. A deterministic pilot bot fills the other three, then the finished
          contract is compared with par. {" "}
          <Link href="/bidding-practice">Single-decision practice →</Link>
        </p>
      </div>

      {!active && (
        <div className="auction-drill-list">
          {drills.map((drill) => (
            <button className="panel panel-b" key={drill.versionId} onClick={() => start(drill)}>
              <span className="badge">{drill.dealer} deals · you sit {drill.learnerSeat}</span>
              <h3>{drill.title}</h3>
              <p className="small">{drill.objective}</p>
              <p className="small dim">Reviewed source · {drill.conceptVersionId}</p>
            </button>
          ))}
        </div>
      )}

      {active && (
        <div className="bidding-layout">
          <main className="panel">
            <div className="panel-b">
              <div className="spread">
                <span className="badge">{active.title}</span>
                <button className="btn btn-s" onClick={pickAnother}>← All drills</button>
              </div>
              <p className="small">{active.objective}</p>

              {run && <RunningAuction run={run} />}

              <div className="bridge-hand">
                <span className="lab">Your hand · {active.learnerSeat}</span>
                {BIDDING_SUITS.map((suit) => (
                  <div className={suit.key === "H" || suit.key === "D" ? "red-suit" : "black-suit"} key={suit.key}>
                    <b>{suit.symbol}</b>
                    <span>{holdingLabel(run?.learnerHand?.[suit.key] ?? "")}</span>
                  </div>
                ))}
              </div>

              {error && <p className="feedback">{error}</p>}

              {run?.status === "in_progress" && run.turn === active.learnerSeat && (
                <>
                  <h2>Your call.</h2>
                  <DrillBiddingBox legalCallKeys={run.legalCallKeys} busy={busy} onCall={choose} />
                </>
              )}
              {run?.status === "in_progress" && run.turn !== active.learnerSeat && (
                <p className="small dim">Waiting on {run.turn}…</p>
              )}

              {run?.status === "complete" && (
                <div className={run.par?.reached ? "note note-k" : "note"}>
                  <span className="lab">Final contract</span>
                  <h3>{run.contractLabel}</h3>
                  <p>
                    Par for this deal is <strong>{run.par?.label}</strong>.{" "}
                    {run.par?.reached ? "You reached it. 🎯" : "You landed somewhere else."}
                  </p>
                  <p className="small">{run.par?.explanation}</p>
                  <div className="spread">
                    <button className="btn btn-p" onClick={restart}>Bid it again</button>
                    <button className="btn btn-s" onClick={pickAnother}>Try another drill</button>
                  </div>
                </div>
              )}
            </div>
          </main>

          <aside className="note">
            <h4>{system.name}</h4>
            <p className="small">{system.disclaimer}</p>

            {run?.learnerReview && run.learnerReview.length > 0 && (
              <>
                <span className="lab">Your calls, reviewed</span>
                <ul className="small">
                  {run.learnerReview.map((entry, index) => (
                    <li key={index}>
                      <strong>{entry.call}</strong> — {RESULT_LABEL[entry.result]}
                      {entry.result !== "preferred" && <> (pilot: {entry.systemCall})</>}
                      <br /><span className="dim">{entry.note}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}

            {run?.botCalls && run.botCalls.length > 0 && (
              <>
                <span className="lab">What the bot did</span>
                <ul className="small dim">
                  {run.botCalls.map((entry, index) => (
                    <li key={index}>{entry.seat} {entry.call} — {entry.rationale}</li>
                  ))}
                </ul>
              </>
            )}
          </aside>
        </div>
      )}
    </>
  );
}
