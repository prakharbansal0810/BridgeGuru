"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type BridgeCard, type BridgeSeat, type CockpitStudent, type HandAnalysis } from "@/lib/api";
import { useSession } from "@/lib/session";
import { ReplayAnalysis } from "../learner-quiz/_shared";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const RANK: Record<number, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "10" };
const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };

const SAMPLE_PBN = `[Deal "N:AQ742.K6.QJ7.T83 KJ9.QJ97.A62.AK6 T85.A854.KT9.QJ5 63.T32.8543.9742"]
[Declarer "S"]
[Contract "3NT"]
[Play "W"]
D4 D7 DA D9
C6 C5 C2 CT
*`;

function Hand({ cards }: { cards: BridgeCard[] }) {
  return (
    <div className="count-hand">
      {(["S", "H", "C", "D"] as const).map((suit) => {
        const ranks = cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank);
        return (
          <div key={suit} className={`count-hand-suit${suit === "H" || suit === "D" ? " red" : ""}`}>
            <b>{SUIT_SYMBOL[suit]}</b>
            <span>{ranks.length ? ranks.map((r) => RANK[r.rank] ?? r.rank).join(" ") : "—"}</span>
          </div>
        );
      })}
    </div>
  );
}

/** "Make a puzzle from this deal" — carves a one-decision, shareable puzzle out
 *  of a fully-played analysed board. The teachable moment is auto-picked (the
 *  first sub-optimal graded play; failing that, the first graded decision). An
 *  instructor can hand it straight to one of their students. */
function MakePuzzlePanel({ a }: { a: HandAnalysis }) {
  const { hasRole } = useSession();
  const isInstructor = hasRole("instructor");
  const [students, setStudents] = useState<CockpitStudent[]>([]);
  const [assignTo, setAssignTo] = useState("");
  const [busy, setBusy] = useState(false);
  const [made, setMade] = useState<{ slug: string; assignedName: string | null } | null>(null);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    if (isInstructor) api.instructorCockpit().then((r) => setStudents(r.students), () => {});
  }, [isInstructor]);

  const src = a.puzzleSource;
  const rep = a.replay;
  if (!src || !rep) return null;

  // The decision to pose: first graded slip, else the first graded play.
  const decision = rep.analysis.plays.find((p) => !p.wasOptimal) ?? rep.analysis.plays[0];
  if (!decision) return null;

  // How many cards were played before that decision, in real order.
  let cut = 0;
  for (let ti = 0; ti < decision.trickNumber - 1; ti++) cut += rep.tricks[ti].cards.length;
  cut += Math.max(0, rep.tricks[decision.trickNumber - 1].cards.findIndex((c) => c.seat === decision.seat));
  const playLog = src.playLog.slice(0, cut);

  const make = async () => {
    setBusy(true);
    setErr(null);
    try {
      const res = await api.createPuzzle({
        title: `${a.contract} · ${SEAT_NAME[decision.seat]} at trick ${decision.trickNumber}`,
        source: "analyse",
        seat: decision.seat,
        dealData: src.dealData,
        playLog,
        assignToLearnerId: assignTo || undefined,
      });
      setMade({ slug: res.puzzle.slug, assignedName: students.find((s) => s.learnerId === assignTo)?.name ?? null });
    } catch (reason) {
      setErr(reason instanceof Error ? reason.message : "Couldn't make the puzzle.");
    } finally {
      setBusy(false);
    }
  };

  if (made) {
    const link = `${typeof window !== "undefined" ? window.location.origin : ""}/puzzle/${made.slug}`;
    return (
      <section className="panel panel-b">
        <span className="lab">Puzzle made</span>
        <p className="small">
          {made.assignedName ? `Assigned to ${made.assignedName} — it's in their instructor lessons.` : "Ready to share."}
        </p>
        <div className="puzcreate-copyrow">
          <input className="field" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
          <a className="btn btn-q btn-sm" href={`/puzzle/${made.slug}`}>Open</a>
        </div>
      </section>
    );
  }

  return (
    <section className="panel panel-b">
      <span className="lab">Make a puzzle from this deal</span>
      <p className="small dim">
        One decision, one link — {SEAT_NAME[decision.seat]} to play at trick {decision.trickNumber}
        {decision.wasOptimal ? "" : " (the card that cost tricks here)"}.
      </p>
      {isInstructor && students.length > 0 && (
        <label className="field" style={{ maxWidth: 320 }}>
          <span className="lab">Assign to a student (optional)</span>
          <select value={assignTo} onChange={(e) => setAssignTo(e.target.value)}>
            <option value="">Don&rsquo;t assign — just a link</option>
            {students.map((s) => <option key={s.learnerId} value={s.learnerId}>{s.name}</option>)}
          </select>
        </label>
      )}
      {err && <p className="feedback">{err}</p>}
      <button className="btn btn-p btn-sm" style={{ marginTop: "var(--s2)" }} disabled={busy} onClick={make}>
        {busy ? "Building…" : assignTo ? "Make & assign" : "Make a puzzle"}
      </button>
    </section>
  );
}

function Results({ a }: { a: HandAnalysis }) {
  const slips = a.plays.filter((p) => !p.wasOptimal);
  return (
    <>
      <section className="panel panel-b">
        <span className="lab">{a.contract}</span>
        <p>
          Double-dummy: declarer takes <b>{a.parDeclarerTricks}</b>, the defence <b>{a.parDefenderTricks}</b>.{" "}
          <span className="small dim">{a.contractResult}.</span>
        </p>
        <div className="analyse-hands">
          {(["N", "E", "S", "W"] as BridgeSeat[]).map((seat) => (
            <div key={seat}>
              <span className="lab">{SEAT_NAME[seat]}{seat === a.declarer ? " · declarer" : ""}</span>
              <Hand cards={a.hands[seat]} />
            </div>
          ))}
        </div>
      </section>

      {a.note && <p className="small dim">{a.note}</p>}

      {a.playsAnalysed > 0 && (
        <section className="panel panel-b">
          <span className="lab">
            {a.graded === "declarer" ? "Declarer & dummy" : "The defenders"}, card by card vs. double-dummy
          </span>
          <p className="small dim">
            {slips.length === 0
              ? "Every graded card was the double-dummy best."
              : `${slips.length} sub-optimal card${slips.length === 1 ? "" : "s"} · ${a.totalTricksLost} trick${a.totalTricksLost === 1 ? "" : "s"} bled.`}
          </p>
          {a.replay ? (
            <ReplayAnalysis tricks={a.replay.tricks} analysis={a.replay.analysis} contract={a.contract} hands={a.hands} />
          ) : (
            <ol className="analyse-plays">
              {a.plays.map((p, i) => (
                <li key={i} className={p.wasOptimal ? "" : "slip"}>
                  <span className="analyse-play-no">T{p.trickNumber}</span>
                  <span className="analyse-play-seat">{SEAT_NAME[p.seat]}</span>
                  <span className="analyse-play-card">{p.cardPlayed}</span>
                  {p.wasOptimal ? (
                    <span className="small dim">✓</span>
                  ) : (
                    <span className="small">
                      −{p.tricksLost} · {p.betterCards} was best
                      {p.themes.length > 0 && (
                        <> · {p.themes.map((t) => <span key={t.slug} className="badge">{t.label}</span>)}</>
                      )}
                      {p.commentary && <span className="analyse-play-comment">{p.commentary}</span>}
                    </span>
                  )}
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {a.weaknessTags.length > 0 && (
        <section className="panel panel-b">
          <span className="lab">Weakness tags</span>
          <ul className="analyse-tags">
            {a.weaknessTags.map((t) => (
              <li key={t.slug}>
                <strong>{t.label}</strong>
                <span className="small dim"> · {t.tricksBled} trick{t.tricksBled === 1 ? "" : "s"} · {t.count}×</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <MakePuzzlePanel a={a} />
    </>
  );
}

export default function AnalysePage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [mode, setMode] = useState<"paste" | "type">("paste");
  const [text, setText] = useState("");
  const [fields, setFields] = useState({ n: "", e: "", s: "", w: "", contract: "3NT", declarer: "S", plays: "" });
  const [grade, setGrade] = useState<"declarer" | "defenders">("declarer");
  const [result, setResult] = useState<HandAnalysis | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => { if (!loading && !(hasRole("learner") || hasRole("instructor"))) router.replace("/auth"); }, [hasRole, loading, router]);

  const run = useCallback(() => {
    setBusy(true);
    setError(null);
    const format = mode === "type" ? "fields" as const : /\|(md|pc|mb|pn)\|/i.test(text) ? "lin" as const : "pbn" as const;
    api
      .analyseHand(mode === "type" ? { format: "fields", fields, grade } : { format, text, grade })
      .then(setResult, setError)
      .finally(() => setBusy(false));
  }, [mode, text, fields, grade]);

  if (!(hasRole("learner") || hasRole("instructor"))) return null;

  return (
    <>
      <div className="phead">
        <span className="lab">Analyse a deal</span>
        <h1>Paste a deal, see where the tricks went</h1>
        <p className="sub">
          A BBO / RealBridge board (LIN), a PBN, or type the four hands. Include the card play and every
          declarer or defender card is scored against double-dummy — the same breakdown the drills use.
        </p>
      </div>

      <div className="analyse-modes">
        <button className={`btn btn-q btn-sm${mode === "paste" ? " is-on" : ""}`} onClick={() => setMode("paste")}>Paste LIN / PBN</button>
        <button className={`btn btn-q btn-sm${mode === "type" ? " is-on" : ""}`} onClick={() => setMode("type")}>Type the hands</button>
      </div>

      <section className="panel panel-b">
        {mode === "paste" ? (
          <>
            <label className="lab" htmlFor="paste">Board</label>
            <textarea
              id="paste"
              className="field"
              rows={8}
              value={text}
              placeholder="Paste a BBO LIN string or a PBN block…"
              onChange={(e) => setText(e.target.value)}
            />
            <button className="btn btn-q btn-sm" type="button" onClick={() => setText(SAMPLE_PBN)}>Load a sample</button>
          </>
        ) : (
          <div className="analyse-fields">
            {(["n", "e", "s", "w"] as const).map((k) => (
              <label key={k} className="field-label">
                <span className="lab">{SEAT_NAME[k.toUpperCase() as BridgeSeat]}</span>
                <input
                  className="field"
                  value={fields[k]}
                  placeholder="AKQ.JT9.876.5432"
                  onChange={(e) => setFields((f) => ({ ...f, [k]: e.target.value }))}
                />
              </label>
            ))}
            <label className="field-label">
              <span className="lab">Contract</span>
              <input className="field" value={fields.contract} onChange={(e) => setFields((f) => ({ ...f, contract: e.target.value }))} />
            </label>
            <label className="field-label">
              <span className="lab">Declarer</span>
              <input className="field" value={fields.declarer} maxLength={2} onChange={(e) => setFields((f) => ({ ...f, declarer: e.target.value }))} />
            </label>
            <label className="field-label analyse-plays-field">
              <span className="lab">Card play (optional)</span>
              <input className="field" value={fields.plays} placeholder="CQ CK C3 C2 HK HA H2 H3 …" onChange={(e) => setFields((f) => ({ ...f, plays: e.target.value }))} />
            </label>
          </div>
        )}

        <div className="analyse-actions">
          <label className="small">
            Grade{" "}
            <select value={grade} onChange={(e) => setGrade(e.target.value as "declarer" | "defenders")}>
              <option value="declarer">declarer &amp; dummy</option>
              <option value="defenders">the defenders</option>
            </select>
          </label>
          <button className="btn btn-p" disabled={busy} onClick={run}>{busy ? "Analysing…" : "Analyse →"}</button>
        </div>
      </section>

      {error && <ErrorPanel error={error} />}
      {result && <Results a={result} />}
    </>
  );
}
