"use client";

import { useEffect, useState } from "react";
import type { AnimationDocument, AnimationScene } from "@/lib/api";

function SceneVisual({ scene, revealed, onReveal }: { scene: AnimationScene; revealed: boolean; onReveal: () => void }) {
  if (scene.type === "table") {
    return <div className="animation-table" aria-label="Bridge table"><span className={scene.focusSeat === "N" ? "focus" : ""}>N</span><span className={scene.focusSeat === "W" ? "focus" : ""}>W</span><i>Bridge</i><span className={scene.focusSeat === "E" ? "focus" : ""}>E</span><span className={scene.focusSeat === "S" ? "focus" : ""}>S</span></div>;
  }
  if (scene.type === "cards") return <div className="animation-cards">{scene.items.map((item, index) => <span key={`${item}-${index}`} style={{ animationDelay: `${index * 90}ms` }}>{item}</span>)}</div>;
  if (scene.type === "auction") return <div className="animation-auction">{scene.items.map((item, index) => <span key={`${item}-${index}`}><small>{["N", "E", "S", "W"][index % 4]}</small>{item}</span>)}</div>;
  if (scene.type === "prompt") return <div className="animation-prompt"><button className="btn btn-q btn-sm" type="button" onClick={onReveal}>{revealed ? "Answer revealed" : "Reveal teaching point"}</button>{revealed && <div className="animation-reveal"><strong>{scene.items[0]}</strong><p>{scene.items[1]}</p></div>}</div>;
  return <div className={`animation-symbol ${scene.type === "title" ? "opening" : ""}`}>{scene.type === "title" ? "♠ ♥ ♦ ♣" : "Think · explain · decide"}</div>;
}

export function AnimationPlayer({ document }: { document: AnimationDocument }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const safeIndex = Math.min(index, document.scenes.length - 1);
  const scene = document.scenes[safeIndex] ?? document.scenes[0];

  useEffect(() => {
    if (!playing || !scene) return;
    const timer = window.setTimeout(() => {
      if (safeIndex >= document.scenes.length - 1) setPlaying(false);
      else { setRevealed(false); setIndex(safeIndex + 1); }
    }, scene.durationSeconds * 1000);
    return () => window.clearTimeout(timer);
  }, [document.scenes.length, playing, safeIndex, scene]);
  if (!scene) return null;

  const move = (next: number) => { setIndex(Math.max(0, Math.min(document.scenes.length - 1, next))); setPlaying(false); setRevealed(false); };
  return <section className="animation-player" aria-label={`${document.title} animated teaching snippet`}>
    <div className="animation-progress">{document.scenes.map((item, itemIndex) => <button type="button" aria-label={`Scene ${itemIndex + 1}: ${item.heading}`} className={itemIndex === safeIndex ? "active" : itemIndex < safeIndex ? "seen" : ""} key={item.id} onClick={() => move(itemIndex)} />)}</div>
    <div className="animation-stage" key={`${scene.id}-${safeIndex}`}>
      <span className="lab">Scene {safeIndex + 1} of {document.scenes.length} · {scene.durationSeconds}s</span>
      <h3>{scene.heading}</h3>
      <p>{scene.body}</p>
      <SceneVisual scene={scene} revealed={revealed} onReveal={() => setRevealed(true)} />
      {scene.annotation && <aside><span className="lab">Instructor callout</span><p>{scene.annotation}</p></aside>}
    </div>
    <div className="animation-controls"><button className="btn btn-q btn-sm" type="button" disabled={safeIndex === 0} onClick={() => move(safeIndex - 1)}>← Previous</button><button className="btn btn-p btn-sm" type="button" onClick={() => { if (!playing && safeIndex === document.scenes.length - 1) { setIndex(0); setRevealed(false); } setPlaying((value) => !value); }}>{playing ? "Pause" : safeIndex === document.scenes.length - 1 ? "Replay" : "Play"}</button><button className="btn btn-q btn-sm" type="button" disabled={safeIndex === document.scenes.length - 1} onClick={() => move(safeIndex + 1)}>Next →</button></div>
  </section>;
}
