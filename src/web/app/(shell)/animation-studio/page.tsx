"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { AnimationPlayer } from "@/components/AnimationPlayer";
import { api, type AnimationDocument, type AnimationDraft, type AnimationScene, type FoundationConcept } from "@/lib/api";
import { useSession } from "@/lib/session";

const SCENE_TYPES: AnimationScene["type"][] = ["title", "table", "cards", "auction", "explain", "prompt"];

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

  const load = useCallback(async () => {
    const [foundations, animationDrafts] = await Promise.all([api.foundations(), api.animationDrafts()]);
    setConcepts(foundations.concepts);
    setDrafts(animationDrafts);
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
    setDocument({ ...document, scenes: document.scenes.map((scene, itemIndex) => itemIndex === index ? { ...scene, ...change } : scene) });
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
        <section className="panel"><div className="panel-b"><span className="lab">Generate a starting point</span><label className="field"><span className="lab">Reviewed concept</span><select value={conceptVersionId} onChange={(event) => setConceptVersionId(event.target.value)}>{concepts.map((concept) => <option value={concept.versionId} key={concept.versionId}>{concept.title} · {concept.level}</option>)}</select></label><label className="field"><span className="lab">My teaching angle</span><textarea rows={5} value={teachingAngle} maxLength={500} onChange={(event) => setTeachingAngle(event.target.value)} /></label><button className="btn btn-p" disabled={busy || teachingAngle.trim().length < 3} onClick={create}>{busy ? "Working…" : "Generate editable animation →"}</button><p className="small dim" style={{ marginTop: "var(--s3)" }}>Generation is deterministic and grounded. It creates structured scenes—not an opaque video—so you can change every word and callout.</p></div></section>
        <section className="draft-list"><span className="lab">My animations</span>{drafts === null ? <p className="small dim">Loading…</p> : drafts.length === 0 ? <p className="small dim">Your private animation drafts will appear here.</p> : drafts.map((draft) => <button className={selected?.id === draft.id ? "draft-row active" : "draft-row"} key={draft.id} onClick={() => open(draft)}><b>{draft.title}</b><span>revision {draft.revision.revisionNumber} · {draft.conceptVersionId}</span><small>{draft.status}</small></button>)}</section>
      </aside>
      <main>{!selected || !document ? <div className="lesson-empty"><span className="lab">Instructor-authored, source-grounded</span><h2>Create a teaching snippet you can make your own</h2><p className="muted">Start from one reviewed concept. BridgeGuru supplies a safe scene structure; you decide the analogy, emphasis, pacing and learner prompts.</p></div> : <div className="animation-editor">
        <div className="lesson-toolbar"><div><span className="lab">Revision {selected.revision.revisionNumber} · {selected.status}</span><input className="lesson-title" value={document.title} maxLength={160} onChange={(event) => setDocument({ ...document, title: event.target.value })} /></div><div className="btn-row"><button className="btn btn-q" disabled={busy} onClick={save}>Save revision</button><button className="btn btn-p" disabled={busy} onClick={toggleReady}>{selected.status === "ready" ? "Return to draft" : "Mark ready for lessons"}</button></div></div>
        <div className="note"><b>Private ownership:</b> another instructor can use the same reviewed source, but cannot read, edit or inherit this animation. A lesson pins the exact ready revision you choose.</div>
        <AnimationPlayer key={selected.id} document={document} />
        <label className="field"><span className="lab">Teaching angle</span><textarea rows={3} maxLength={500} value={document.teachingAngle} onChange={(event) => setDocument({ ...document, teachingAngle: event.target.value })} /></label>
        {document.scenes.map((scene, index) => <section className="animation-scene-editor" key={scene.id}><header><div><span className="lab">Scene {index + 1}</span><b>{scene.type}</b></div><div className="btn-row"><button className="btn btn-q btn-sm" type="button" disabled={index === 0} onClick={() => moveScene(index, -1)}>↑</button><button className="btn btn-q btn-sm" type="button" disabled={index === document.scenes.length - 1} onClick={() => moveScene(index, 1)}>↓</button><button className="btn btn-q btn-sm" type="button" disabled={document.scenes.length <= 3} onClick={() => removeScene(index)}>Remove</button></div></header><div className="lesson-fields"><label><span className="lab">Scene type</span><select value={scene.type} onChange={(event) => updateScene(index, { type: event.target.value as AnimationScene["type"] })}>{SCENE_TYPES.map((type) => <option key={type}>{type}</option>)}</select></label><label><span className="lab">Seconds</span><input type="number" min={2} max={20} value={scene.durationSeconds} onChange={(event) => updateScene(index, { durationSeconds: Number(event.target.value) })} /></label><label><span className="lab">Heading</span><input value={scene.heading} maxLength={160} onChange={(event) => updateScene(index, { heading: event.target.value })} /></label><label><span className="lab">Visual items · one per line</span><textarea value={scene.items.join("\n")} onChange={(event) => updateScene(index, { items: event.target.value.split("\n").map((item) => item.trim()).filter(Boolean).slice(0, 13) })} /></label><label className="wide"><span className="lab">Learner explanation</span><textarea value={scene.body} maxLength={1000} onChange={(event) => updateScene(index, { body: event.target.value })} /></label><label className="wide"><span className="lab">My learner-visible callout</span><textarea value={scene.annotation} maxLength={1000} onChange={(event) => updateScene(index, { annotation: event.target.value })} /></label></div></section>)}
        <div className="btn-row"><button className="btn btn-q" disabled={document.scenes.length >= 10} onClick={addScene}>+ Add scene</button><Link className="btn btn-q" href="/instructor-lessons">Attach in lesson builder →</Link></div>
      </div>}</main>
    </div>
    {message && <div className="toast-message" role="status">{message}</div>}
  </>;
}
