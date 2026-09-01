"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { AnimationPlayer } from "@/components/AnimationPlayer";
import { CardPalette } from "@/components/CardPalette";
import { BriefHelp } from "@/components/BriefHelp";
import { api, type AnimationDeal, type AnimationDocument, type AnimationDraft, type AnimationScene, type BridgeSeat, type DealStrain, type FoundationConcept } from "@/lib/api";
import { fullDeckTokens, normalizeCardToken, SUIT_GLYPH, tokenSortKey } from "@/lib/cardText";
import { SAMPLE_ANIMATION_BRIEF } from "@/lib/contentBrief";
import { downloadJson, fileSlug } from "@/lib/download";
import { useSession } from "@/lib/session";

const SCENE_TYPES: AnimationScene["type"][] = ["title", "table", "cards", "auction", "explain", "prompt", "deal"];
const SEATS: readonly BridgeSeat[] = ["N", "E", "S", "W"];
const STRAINS: readonly DealStrain[] = ["S", "H", "D", "C", "NT"];
const nextSeat = (seat: BridgeSeat): BridgeSeat => SEATS[(SEATS.indexOf(seat) + 1) % 4];

function emptyDeal(): AnimationDeal {
  return { hands: { N: [], E: [], S: [], W: [] }, level: 3, strain: "NT", declarer: "S", openingLeader: "W", play: [], ddDeclarerTricks: 0, checkpoints: [] };
}

function DealSceneEditor({ deal, onChange }: { deal: AnimationDeal; onChange: (deal: AnimationDeal) => void }) {
  const [seat, setSeat] = useState<BridgeSeat>("N");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const assigned = new Set<string>([...deal.hands.N, ...deal.hands.E, ...deal.hands.S, ...deal.hands.W]);
  // Any hand/contract edit invalidates a previously built play-through.
  const edited = (next: Partial<AnimationDeal>) => onChange({ ...deal, play: [], ddDeclarerTricks: 0, ...next });

  const place = (token: string) => {
    if (assigned.has(token) || deal.hands[seat].length >= 13) return;
    edited({ hands: { ...deal.hands, [seat]: [...deal.hands[seat], token].sort((a, b) => tokenSortKey(a) - tokenSortKey(b)) } });
  };
  const removeCard = (from: BridgeSeat, token: string) => edited({ hands: { ...deal.hands, [from]: deal.hands[from].filter((t) => t !== token) } });
  const clearAll = () => edited({ hands: { N: [], E: [], S: [], W: [] } });
  const fillRemaining = () => {
    const pool = fullDeckTokens().filter((t) => !assigned.has(t));
    for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; }
    const hands = { N: [...deal.hands.N], E: [...deal.hands.E], S: [...deal.hands.S], W: [...deal.hands.W] };
    for (const token of pool) { const target = SEATS.find((s) => hands[s].length < 13); if (!target) break; hands[target].push(token); }
    for (const s of SEATS) hands[s].sort((a, b) => tokenSortKey(a) - tokenSortKey(b));
    edited({ hands });
  };
  const shuffleFull = () => { edited({ hands: { N: [], E: [], S: [], W: [] } }); setTimeout(fillRemaining, 0); };

  const setContract = (next: Partial<Pick<AnimationDeal, "level" | "strain" | "declarer">>) => {
    const declarer = next.declarer ?? deal.declarer;
    edited({ ...next, declarer, openingLeader: nextSeat(declarer) });
  };

  const build = async () => {
    setBusy(true); setError(null); setMessage(null);
    try {
      const result = await api.buildDealPlay({ hands: deal.hands, level: deal.level, strain: deal.strain, declarer: deal.declarer });
      onChange({ ...deal, play: result.play, ddDeclarerTricks: result.ddDeclarerTricks, openingLeader: result.openingLeader });
      setMessage(`Double-dummy: ${deal.level}${deal.strain === "NT" ? "NT" : SUIT_GLYPH[deal.strain]} by ${deal.declarer} — ${result.verdict} (${result.ddDeclarerTricks} tricks). Play-through ready.`);
    } catch (err) { setError(err instanceof Error ? err.message : "Could not build the play-through."); }
    finally { setBusy(false); }
  };

  const undealt = fullDeckTokens().filter((t) => !assigned.has(t));
  const complete = SEATS.every((s) => deal.hands[s].length === 13) && undealt.length === 0;

  return (
    <div className="deal-editor">
      <p className="small dim">Deal all 52 cards, set the contract, then build the double-dummy play-through the learner will step through.</p>

      <div className="deal-editor-seatbar">
        <span className="lab">Deal to</span>
        {SEATS.map((s) => <button key={s} type="button" className={`btn btn-sm ${seat === s ? "btn-p" : "btn-q"}`} onClick={() => setSeat(s)}>{s} ({deal.hands[s].length})</button>)}
      </div>
      <CardPalette onPick={place} disabled={assigned} />

      <div className="deal-editor-hands">
        {SEATS.map((s) => (
          <div className={`deal-editor-hand${deal.hands[s].length === 13 ? " ok" : ""}`} key={s}>
            <span className="lab">{s} — {deal.hands[s].length}/13</span>
            <div className="deal-editor-chips">
              {deal.hands[s].map((token) => <button key={token} type="button" className="deal-editor-chip" onClick={() => removeCard(s, token)} aria-label={`Remove ${token} from ${s}`}>{token} ✕</button>)}
            </div>
          </div>
        ))}
      </div>
      <p className="small dim">{undealt.length === 0 ? "All 52 cards dealt." : `${undealt.length} undealt: ${undealt.join(" ")}`}</p>
      <div className="btn-row">
        <button type="button" className="btn btn-q btn-sm" onClick={fillRemaining} disabled={undealt.length === 0}>Fill remaining</button>
        <button type="button" className="btn btn-q btn-sm" onClick={shuffleFull}>Shuffle a full deal</button>
        <button type="button" className="btn btn-q btn-sm" onClick={clearAll}>Clear</button>
      </div>

      <div className="deal-editor-contract">
        <label><span className="lab">Level</span><select value={deal.level} onChange={(e) => setContract({ level: Number(e.target.value)})}>{[1, 2, 3, 4, 5, 6, 7].map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
        <label><span className="lab">Strain</span><select value={deal.strain} onChange={(e) => setContract({ strain: e.target.value as DealStrain })}>{STRAINS.map((s) => <option key={s} value={s}>{s === "NT" ? "NT" : SUIT_GLYPH[s]}</option>)}</select></label>
        <label><span className="lab">Declarer</span><select value={deal.declarer} onChange={(e) => setContract({ declarer: e.target.value as BridgeSeat })}>{SEATS.map((s) => <option key={s} value={s}>{s}</option>)}</select></label>
        <span className="small dim">Opening lead: {nextSeat(deal.declarer)}</span>
      </div>

      <div className="btn-row">
        <button type="button" className="btn btn-p" disabled={!complete || busy} onClick={build}>{busy ? "Solving…" : deal.play.length ? "Rebuild play-through" : "Build play-through →"}</button>
        {deal.play.length > 0 && <span className="small dim">✓ {deal.play.length}-card line saved</span>}
      </div>
      {message && <div className="note note-k"><p className="small">{message}</p></div>}
      {error && <div className="note" style={{ borderLeftColor: "var(--warn)" }}><p className="small">{error}</p></div>}

      <div className="deal-editor-checkpoints">
        <span className="lab">Checkpoint questions <span className="dim small">— asked mid play-through</span></span>
        {deal.checkpoints.map((cp, i) => (
          <div className="deal-editor-checkpoint" key={i}>
            <label><span className="lab">After trick</span><select value={cp.afterTrick} onChange={(e) => onChange({ ...deal, checkpoints: deal.checkpoints.map((c, j) => j === i ? { ...c, afterTrick: Number(e.target.value) } : c) })}>{Array.from({ length: 12 }, (_, n) => n + 1).map((n) => <option key={n} value={n}>{n}</option>)}</select></label>
            <input placeholder="Question to ask the class" value={cp.question} maxLength={300} onChange={(e) => onChange({ ...deal, checkpoints: deal.checkpoints.map((c, j) => j === i ? { ...c, question: e.target.value } : c) })} />
            <input placeholder="Answer to reveal" value={cp.answer} maxLength={600} onChange={(e) => onChange({ ...deal, checkpoints: deal.checkpoints.map((c, j) => j === i ? { ...c, answer: e.target.value } : c) })} />
            <button type="button" className="btn btn-q btn-sm" onClick={() => onChange({ ...deal, checkpoints: deal.checkpoints.filter((_, j) => j !== i) })}>Remove</button>
          </div>
        ))}
        {deal.checkpoints.length < 8 && <button type="button" className="btn btn-q btn-sm" onClick={() => onChange({ ...deal, checkpoints: [...deal.checkpoints, { afterTrick: Math.min(deal.checkpoints.length + 1, 12), question: "", answer: "" }] })}>+ Add checkpoint</button>}
      </div>
    </div>
  );
}

export default function AnimationStudioPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [concepts, setConcepts] = useState<FoundationConcept[]>([]);
  const [drafts, setDrafts] = useState<AnimationDraft[] | null>(null);
  const [conceptVersionId, setConceptVersionId] = useState("partnership-objective-v1");
  const [teachingAngle, setTeachingAngle] = useState("Use a concrete table example, then pause so the learner explains the idea back in their own words.");
  const [selected, setSelected] = useState<AnimationDraft | null>(null);
  const [document, setDocument] = useState<AnimationDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [aiEnabled, setAiEnabled] = useState(false);
  const [polishBrief, setPolishBrief] = useState("");
  const [showPolish, setShowPolish] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const load = useCallback(async () => {
    const [foundations, studio] = await Promise.all([api.foundations(), api.animationStudio()]);
    setConcepts(foundations.concepts);
    setDrafts(studio.drafts);
    setAiEnabled(studio.aiEnabled);
  }, []);
  useEffect(() => { if (!loading && !hasRole("instructor")) router.replace("/register/instructor"); }, [hasRole, loading, router]);
  useEffect(() => { if (!hasRole("instructor")) return; const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [hasRole, load]);

  async function create() {
    setBusy(true); setMessage(null);
    try {
      const draft = await api.createAnimationDraft({ conceptVersionId, teachingAngle });
      setSelected(draft); setDocument(draft.revision.document); await load();
      setMessage("Editable animation generated from the reviewed concept.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to generate the animation."); }
    finally { setBusy(false); }
  }
  function open(draft: AnimationDraft) { setSelected(draft); setDocument(draft.revision.document); setMessage(null); }
  function updateScene(index: number, change: Partial<AnimationScene>) {
    if (!document) return;
    setDocument({ ...document, scenes: document.scenes.map((scene, itemIndex) => {
      if (itemIndex !== index) return scene;
      const next = { ...scene, ...change };
      // A scene switched to "deal" needs an empty deal to edit.
      if (next.type === "deal" && !next.deal) next.deal = emptyDeal();
      return next;
    }) });
  }
  function moveScene(index: number, direction: -1 | 1) {
    if (!document) return;
    const nextIndex = index + direction;
    if (nextIndex < 0 || nextIndex >= document.scenes.length) return;
    const scenes = [...document.scenes];
    [scenes[index], scenes[nextIndex]] = [scenes[nextIndex], scenes[index]];
    setDocument({ ...document, scenes });
  }
  function addScene() {
    if (!document || document.scenes.length >= 10) return;
    const scene: AnimationScene = { id: `scene-${Date.now()}`, type: "explain", durationSeconds: 7, heading: "Add your teaching point", body: "Describe the idea the learner should see here.", annotation: "Add the callout you would make while teaching.", items: [] };
    setDocument({ ...document, scenes: [...document.scenes, scene] });
  }
  function removeScene(index: number) {
    if (!document || document.scenes.length <= 3) return;
    setDocument({ ...document, scenes: document.scenes.filter((_, itemIndex) => itemIndex !== index) });
  }
  async function saveDocument(note = "Instructor animation edit") {
    if (!selected || !document) return null;
    const saved = await api.reviseAnimationDraft(selected.id, document, note);
    setSelected(saved); setDocument(saved.revision.document); await load();
    return saved;
  }
  async function save() {
    setBusy(true); setMessage(null);
    try { const saved = await saveDocument(); if (saved) setMessage(`Animation revision ${saved.revision.revisionNumber} saved as a private draft.`); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Unable to save the animation."); }
    finally { setBusy(false); }
  }
  async function polish() {
    if (!selected || polishBrief.trim().length < 20) return;
    setBusy(true); setMessage(null);
    try {
      const saved = await api.polishAnimation(selected.id, polishBrief.trim());
      setSelected(saved); setDocument(saved.revision.document); await load();
      setShowPolish(false); setPolishBrief("");
      setMessage(`AI polish applied as revision ${saved.revision.revisionNumber} — review every scene before marking it ready.`);
    } catch (error) { setMessage(error instanceof Error ? error.message : "AI polish failed. Your draft is unchanged."); }
    finally { setBusy(false); }
  }
  async function importJson(file: File) {
    setBusy(true); setMessage(null);
    try {
      const parsed = JSON.parse(await file.text());
      const draft = await api.importAnimation(parsed);
      setSelected(draft); setDocument(draft.revision.document); await load();
      setMessage("Imported as a new draft — review it and mark it ready when it's right.");
    } catch (error) {
      setMessage(error instanceof SyntaxError ? "That file isn't valid JSON." : error instanceof Error ? error.message : "Couldn't import that file.");
    } finally { setBusy(false); }
  }

  async function toggleReady() {
    if (!selected || !document) return;
    setBusy(true); setMessage(null);
    try {
      let current = selected;
      if (JSON.stringify(document) !== JSON.stringify(selected.revision.document)) current = (await saveDocument("Saved before readiness review")) ?? selected;
      const nextStatus = current.status === "ready" ? "draft" : "ready";
      const updated = await api.setAnimationStatus(current.id, nextStatus);
      setSelected(updated); setDocument(updated.revision.document); await load();
      setMessage(nextStatus === "ready" ? "Animation is ready to attach to your lessons." : "Animation returned to private draft status.");
    } catch (error) { setMessage(error instanceof Error ? error.message : "Unable to update readiness."); }
    finally { setBusy(false); }
  }
  if (!hasRole("instructor")) return null;

  return <>
    <div className="phead"><span className="lab">Instructor workspace</span><h1>Animation studio</h1><p className="sub">Turn reviewed Bridge foundations into short, editable scene sequences. Your teaching angle, annotations and revisions belong only to you until you attach a ready revision to a learner lesson.</p></div>
    <div className="animation-studio">
      <aside className="lesson-sidebar">
        <section className="panel"><div className="panel-b"><span className="lab">Generate a starting point</span><label className="field"><span className="lab">Reviewed concept</span><select value={conceptVersionId} onChange={(event) => setConceptVersionId(event.target.value)}>{concepts.map((concept) => <option value={concept.versionId} key={concept.versionId}>{concept.title} · {concept.level}</option>)}</select></label><label className="field"><span className="lab">My teaching angle</span><textarea rows={5} value={teachingAngle} maxLength={500} onChange={(event) => setTeachingAngle(event.target.value)} /></label><button className="btn btn-p" disabled={busy || teachingAngle.trim().length < 3} onClick={create}>{busy ? "Working…" : "Generate editable animation →"}</button><p className="small dim" style={{ marginTop: "var(--s3)" }}>Generation is deterministic and grounded — structured scenes, not an opaque video, so you can change every word and callout.{aiEnabled ? " Once you have a draft, “Polish with AI” reshapes the wording to your brief; the bridge facts and card data stay put." : ""}</p>{aiEnabled && <BriefHelp sample={SAMPLE_ANIMATION_BRIEF} />}</div></section>
        <section className="draft-list"><span className="lab">My animations</span>{drafts === null ? <p className="small dim">Loading…</p> : drafts.length === 0 ? <p className="small dim">Your private animation drafts will appear here.</p> : drafts.map((draft) => <button className={selected?.id === draft.id ? "draft-row active" : "draft-row"} key={draft.id} onClick={() => open(draft)}><b>{draft.title}</b><span>revision {draft.revision.revisionNumber} · {draft.conceptVersionId}</span><small>{draft.status}</small></button>)}</section>
      </aside>
      <main>{!selected || !document ? <div className="lesson-empty"><span className="lab">Instructor-authored, source-grounded</span><h2>Create a teaching snippet you can make your own</h2><p className="muted">Start from one reviewed concept. BridgeGuru supplies a safe scene structure; you decide the analogy, emphasis, pacing and learner prompts.</p></div> : <div className="animation-editor">
        <div className="lesson-toolbar"><div><span className="lab">Revision {selected.revision.revisionNumber} · {selected.status}</span><input className="lesson-title" value={document.title} maxLength={160} onChange={(event) => setDocument({ ...document, title: event.target.value })} /></div><div className="btn-row">
          {aiEnabled && <button className="btn btn-q" disabled={busy} onClick={() => setShowPolish((v) => !v)}>{showPolish ? "Cancel" : "Polish with AI"}</button>}
          <button className="btn btn-q" disabled={busy} onClick={() => downloadJson(`animation-${fileSlug(document.title)}`, document)}>Download JSON</button>
          <button className="btn btn-q" disabled={busy} onClick={() => fileInputRef.current?.click()}>Import JSON</button>
          <button className="btn btn-q" disabled={busy} onClick={save}>Save revision</button>
          <button className="btn btn-p" disabled={busy} onClick={toggleReady}>{selected.status === "ready" ? "Return to draft" : "Mark ready for lessons"}</button>
        </div></div>
        <input ref={fileInputRef} type="file" accept="application/json,.json" style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void importJson(f); }} />
        {showPolish && aiEnabled && (
          <div className="note note-k polish-box">
            <label className="lab" htmlFor="polish-brief">Your brief — the LLM reshapes the wording to fit it</label>
            <textarea id="polish-brief" className="field" rows={6} maxLength={2000} value={polishBrief} placeholder={SAMPLE_ANIMATION_BRIEF} onChange={(e) => setPolishBrief(e.target.value)} />
            <button className="btn btn-p btn-sm" disabled={busy || polishBrief.trim().length < 20} onClick={polish}>{busy ? "Polishing…" : "Polish with AI →"}</button>
          </div>
        )}
        <div className="note"><b>Private ownership:</b> another instructor can use the same reviewed source, but cannot read, edit or inherit this animation. A lesson pins the exact ready revision you choose.</div>
        <AnimationPlayer key={selected.id} document={document} />
        <label className="field"><span className="lab">Teaching angle</span><textarea rows={3} maxLength={500} value={document.teachingAngle} onChange={(event) => setDocument({ ...document, teachingAngle: event.target.value })} /></label>
        {document.scenes.map((scene, index) => {
          const showItems = scene.type === "cards" || scene.type === "table" || scene.type === "auction";
          const showCardPalette = scene.type === "cards" || scene.type === "table";
          const isPrompt = scene.type === "prompt";
          return <section className="animation-scene-editor" key={scene.id}>
            <header>
              <div><span className="lab">Scene {index + 1}</span><b>{scene.type}</b></div>
              <div className="btn-row">
                <button className="btn btn-q btn-sm" type="button" disabled={index === 0} onClick={() => moveScene(index, -1)}>↑</button>
                <button className="btn btn-q btn-sm" type="button" disabled={index === document.scenes.length - 1} onClick={() => moveScene(index, 1)}>↓</button>
                <button className="btn btn-q btn-sm" type="button" disabled={document.scenes.length <= 3} onClick={() => removeScene(index)}>Remove</button>
              </div>
            </header>
            <div className="lesson-fields">
              <label><span className="lab">Scene type</span><select value={scene.type} onChange={(event) => updateScene(index, { type: event.target.value as AnimationScene["type"] })}>{SCENE_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label>
              {scene.type !== "deal" && <label><span className="lab">Seconds</span><input type="number" min={2} max={20} value={scene.durationSeconds} onChange={(event) => updateScene(index, { durationSeconds: Number(event.target.value) })} /></label>}
              <label className="wide"><span className="lab">Heading</span><input value={scene.heading} maxLength={160} onChange={(event) => updateScene(index, { heading: event.target.value })} /></label>
              {showItems && <label className="wide">
                <span className="lab">
                  {scene.type === "auction" ? "Auction calls · one per line" : "Visual items · one per line"}
                  <span className="dim small"> — {scene.type === "auction" ? "e.g. 1NT, then Pass, 2♣, 2♥…" : "cards render as faces; type ♠K or hk"}</span>
                </span>
                <textarea
                  value={scene.items.join("\n")}
                  onChange={(event) => updateScene(index, { items: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, 13) })}
                  onBlur={(event) => updateScene(index, { items: event.target.value.split("\n").map((line) => (showCardPalette ? normalizeCardToken(line) ?? line.trim() : line.trim())).filter(Boolean).slice(0, 13) })}
                />
                {showCardPalette && <details className="scene-card-palette"><summary>Insert a card</summary><CardPalette onPick={(token) => updateScene(index, { items: [...scene.items, token].slice(0, 13) })} /></details>}
              </label>}
              {isPrompt && <>
                <label className="wide"><span className="lab">Teaching point <span className="dim small">— the bold line shown when the learner reveals the answer</span></span>
                  <input value={scene.items[0] ?? ""} maxLength={200} placeholder="e.g. Duck the first round to keep the ace as an entry."
                    onChange={(event) => updateScene(index, { items: [event.target.value, scene.items[1] ?? ""] })} /></label>
                <label className="wide"><span className="lab">Explanation <span className="dim small">— the sentence shown underneath it</span></span>
                  <textarea value={scene.items[1] ?? ""} maxLength={600} placeholder="Why that is the right play, in one or two sentences."
                    onChange={(event) => updateScene(index, { items: [scene.items[0] ?? "", event.target.value] })} /></label>
              </>}
              {scene.type === "deal" && <div className="wide"><DealSceneEditor deal={scene.deal ?? emptyDeal()} onChange={(deal) => updateScene(index, { deal })} /></div>}
              <label className="wide"><span className="lab">Learner explanation</span><textarea value={scene.body} maxLength={1000} onChange={(event) => updateScene(index, { body: event.target.value })} /></label>
              <label className="wide"><span className="lab">My learner-visible callout</span><textarea value={scene.annotation} maxLength={1000} onChange={(event) => updateScene(index, { annotation: event.target.value })} /></label>
            </div>
          </section>;
        })}
        <div className="btn-row"><button className="btn btn-q" disabled={document.scenes.length >= 10} onClick={addScene}>+ Add scene</button><Link className="btn btn-q" href="/instructor-lessons">Attach in lesson builder →</Link></div>
      </div>}</main>
    </div>
    {message && <div className="toast-message" role="status">{message}</div>}
  </>;
}
