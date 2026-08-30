"use client";

import { useEffect, useState } from "react";
import type { AnimationDocument, AnimationScene } from "@/lib/api";

const SUIT_LETTER: Record<string, string> = { "♠": "S", "♥": "H", "♦": "D", "♣": "C" };
const RANK_FILE: Record<string, string> = { A: "A", K: "K", Q: "Q", J: "J", T: "10", "10": "10", "9": "9", "8": "8", "7": "7", "6": "6", "5": "5", "4": "4", "3": "3", "2": "2" };

/** A scene `items` entry like "♥K", "A♠" or "10♦" -> a real card face; anything
 *  else (a phrase, a bid) returns null and is rendered as a plain chip. */
function parseCardString(raw: string): { file: string; label: string } | null {
  const suitMatch = raw.match(/[♠♥♦♣]/);
  if (!suitMatch) return null;
  const rankToken = raw.replace(/[♠♥♦♣\s]/g, "").toUpperCase();
  const rankFile = RANK_FILE[rankToken];
  if (!rankFile) return null;
  // rankFile spells the ten as "10", so the label reads "♥10" not "♥T".
  return { file: `${rankFile}${SUIT_LETTER[suitMatch[0]]}`, label: `${suitMatch[0]}${rankFile}` };
}

/** Renders a call, colouring the ♥ / ♦ glyph red. */
function AuctionCall({ call }: { call: string }) {
  return <>{call.split(/([♥♦])/).map((part, index) => (part === "♥" || part === "♦")
    ? <span key={index} className="red-suit">{part}</span>
    : <span key={index}>{part}</span>)}</>;
}

function SceneVisual({ scene, revealed, onReveal }: { scene: AnimationScene; revealed: boolean; onReveal: () => void }) {
  if (scene.type === "table") {
    return <div className="animation-table" aria-label="Bridge table">
      <span className={scene.focusSeat === "N" ? "focus" : ""}>N</span>
      <span className={scene.focusSeat === "W" ? "focus" : ""}>W</span><i>Bridge</i><span className={scene.focusSeat === "E" ? "focus" : ""}>E</span>
      <span className={scene.focusSeat === "S" ? "focus" : ""}>S</span>
      {scene.items.length > 0 && <ul className="animation-table-notes">{scene.items.map((item, index) => <li key={`${item}-${index}`}>{item}</li>)}</ul>}
    </div>;
  }
  if (scene.type === "cards") {
    const perCard = Math.max(120, Math.floor((scene.durationSeconds * 1000) / Math.max(scene.items.length, 1)));
    return <div className="animation-cards">{scene.items.map((item, index) => {
      const card = parseCardString(item);
      return <span key={`${item}-${index}`} className={card ? "is-face" : ""} style={{ animationDelay: `${index * perCard}ms` }}>
        {card ? <img src={`/cards/${card.file}.svg`} alt={card.label} draggable={false} /> : item}
      </span>;
    })}</div>;
  }
  if (scene.type === "auction") {
    return <div className="animation-auction-grid" role="table" aria-label="Auction">
      <div className="auction-head">{["North", "East", "South", "West"].map((seat) => <span key={seat}>{seat}</span>)}</div>
      <div className="auction-calls">{scene.items.map((item, index) => <span key={`${item}-${index}`} style={{ animationDelay: `${index * 260}ms` }}><AuctionCall call={item} /></span>)}</div>
    </div>;
  }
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
