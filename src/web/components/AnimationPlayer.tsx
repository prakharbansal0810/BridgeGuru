"use client";

import { useEffect, useMemo, useState } from "react";
import type { AnimationDeal, AnimationDocument, AnimationScene, BridgeSeat } from "@/lib/api";
import { SUIT_GLYPH, parseCardLoose, tokenSortKey, type CardSuit } from "@/lib/cardText";
import { Suited } from "@/components/Suited";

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

function CardFace({ token, faded }: { token: string; faded?: boolean }) {
  const card = parseCardString(token);
  if (!card) return <span className={`dealwalk-chip${faded ? " faded" : ""}`}>{token}</span>;
  return <img className={`dealwalk-card${faded ? " faded" : ""}`} src={`/cards/${card.file}.svg`} alt={card.label} draggable={false} />;
}

const SEAT_NAME: Record<BridgeSeat, string> = { N: "North", E: "East", S: "South", W: "West" };

function strainLabel(strain: AnimationDeal["strain"]): string {
  return strain === "NT" ? "NT" : SUIT_GLYPH[strain as CardSuit];
}
const Strain = ({ strain }: { strain: AnimationDeal["strain"] }) => <Suited>{strainLabel(strain)}</Suited>;

/** Local (client-safe) trick winner — highest trump, else highest of the suit led. */
function trickWinner(cards: { seat: BridgeSeat; token: string }[], strain: AnimationDeal["strain"]): BridgeSeat {
  const parsed = cards.map((c) => ({ seat: c.seat, ...parseCardLoose(c.token)! }));
  const trump = strain === "NT" ? null : (strain as CardSuit);
  const led = parsed[0].suit;
  const pool = trump && parsed.some((p) => p.suit === trump)
    ? parsed.filter((p) => p.suit === trump)
    : parsed.filter((p) => p.suit === led);
  return pool.reduce((best, p) => (p.value > best.value ? p : best)).seat;
}

function DealHand({ label, tokens, played, isDummy, isDeclarer }: { label: string; tokens: string[]; played: Set<string>; isDummy: boolean; isDeclarer: boolean }) {
  const bySuit = (["S", "H", "C", "D"] as CardSuit[]).map((suit) => ({
    suit,
    cards: tokens
      .filter((t) => parseCardLoose(t)?.suit === suit)
      .sort((a, b) => tokenSortKey(a) - tokenSortKey(b)),
  }));
  return (
    <div className={`dealwalk-hand${isDummy ? " is-dummy" : ""}`}>
      <span className="dealwalk-hand-label">{label}{isDeclarer ? " · declarer" : isDummy ? " · dummy" : ""}</span>
      {bySuit.map(({ suit, cards }) => (
        <div className="dealwalk-hand-suit" key={suit}>
          {cards.length === 0
            ? <span className="dealwalk-void"><Suited>{`${SUIT_GLYPH[suit]} —`}</Suited></span>
            : cards.map((token) => <CardFace key={token} token={token} faded={played.has(token)} />)}
        </div>
      ))}
    </div>
  );
}

function DealPlayback({ deal }: { deal: AnimationDeal }) {
  const tricks = useMemo(() => {
    const grouped: { seat: BridgeSeat; token: string }[][] = Array.from({ length: 13 }, () => []);
    for (const entry of deal.play) grouped[entry.trick - 1]?.push({ seat: entry.seat, token: entry.card });
    return grouped.filter((t) => t.length > 0);
  }, [deal.play]);

  const [index, setIndex] = useState(0);
  const [revealed, setRevealed] = useState(false);
  const [playing, setPlaying] = useState(false);
  const safeIndex = Math.min(index, Math.max(tricks.length - 1, 0));
  const currentTrick = tricks[safeIndex] ?? [];

  useEffect(() => {
    if (!playing) return;
    const timer = window.setTimeout(() => {
      if (safeIndex >= tricks.length - 1) setPlaying(false);
      else { setRevealed(false); setIndex(safeIndex + 1); }
    }, 2800);
    return () => window.clearTimeout(timer);
  }, [playing, safeIndex, tricks.length]);

  if (tricks.length === 0) {
    return <div className="dealwalk-playback"><p className="small dim">This deal has no play-through yet.</p></div>;
  }

  const playedByTrick = tricks.map((t) => t.map((c) => c.token));
  const playedThrough = new Set(playedByTrick.slice(0, safeIndex + 1).flat());
  const winners = tricks.slice(0, safeIndex + 1).map((t) => trickWinner(t, deal.strain));
  const declaringSide: BridgeSeat[] = deal.declarer === "N" || deal.declarer === "S" ? ["N", "S"] : ["E", "W"];
  const declarerTricks = winners.filter((w) => declaringSide.includes(w)).length;
  const trumpWinner = trickWinner(currentTrick, deal.strain);

  const move = (next: number) => { setIndex(Math.max(0, Math.min(tricks.length - 1, next))); setPlaying(false); setRevealed(false); };
  const trickNumber = safeIndex + 1;
  const checkpoint = deal.checkpoints.find((c) => c.afterTrick === trickNumber);
  const target = 6 + deal.level;
  const diff = deal.ddDeclarerTricks - target;
  const verdict = diff === 0 ? "makes exactly" : diff > 0 ? `makes +${diff}` : `${-diff} down`;

  return (
    <section className="animation-player dealwalk-playback" aria-label="Deal walkthrough">
      <div className="animation-progress">
        {tricks.map((_, i) => (
          <button type="button" key={i} aria-label={`Trick ${i + 1}`} className={i === safeIndex ? "active" : i < safeIndex ? "seen" : ""} onClick={() => move(i)} />
        ))}
      </div>
      <div className="dealwalk-playback-body">
        <p className="dealwalk-contract">
          {deal.level}<Strain strain={deal.strain} /> by {SEAT_NAME[deal.declarer]} · opening lead {SEAT_NAME[deal.openingLeader]} ·{" "}
          <b>trick {trickNumber} of {tricks.length}</b> · declarer has won {declarerTricks}
        </p>
        <div className="dealwalk-table">
          <div className="dealwalk-slot dealwalk-slot-n"><DealHand label="North" tokens={deal.hands.N} played={playedThrough} isDummy={deal.declarer === "S"} isDeclarer={deal.declarer === "N"} /></div>
          <div className="dealwalk-slot dealwalk-slot-w"><DealHand label="West" tokens={deal.hands.W} played={playedThrough} isDummy={deal.declarer === "E"} isDeclarer={deal.declarer === "W"} /></div>
          <div className="dealwalk-slot dealwalk-trick" aria-label={`Trick ${trickNumber}`}>
            {currentTrick.map(({ seat, token }) => (
              <div className={`dealwalk-trick-card dealwalk-trick-${seat.toLowerCase()}${seat === trumpWinner ? " wins" : ""}`} key={seat}>
                <span className="dealwalk-trick-seat">{seat}</span>
                <CardFace token={token} />
              </div>
            ))}
          </div>
          <div className="dealwalk-slot dealwalk-slot-e"><DealHand label="East" tokens={deal.hands.E} played={playedThrough} isDummy={deal.declarer === "W"} isDeclarer={deal.declarer === "E"} /></div>
          <div className="dealwalk-slot dealwalk-slot-s"><DealHand label="South" tokens={deal.hands.S} played={playedThrough} isDummy={deal.declarer === "N"} isDeclarer={deal.declarer === "S"} /></div>
        </div>
        {checkpoint && (
          <div className="animation-prompt">
            <p className="dealwalk-checkpoint-q"><span className="lab">Checkpoint · after trick {checkpoint.afterTrick}</span>{checkpoint.question}</p>
            <button className="btn btn-q btn-sm" type="button" onClick={() => setRevealed((v) => !v)}>{revealed ? "Hide answer" : "Reveal answer"}</button>
            {revealed && <div className="animation-reveal"><p>{checkpoint.answer}</p></div>}
          </div>
        )}
        {safeIndex === tricks.length - 1 && (
          <p className="dealwalk-outcome">Declarer made <b>{deal.ddDeclarerTricks}</b> — {deal.level}<Strain strain={deal.strain} /> {verdict} (double-dummy).</p>
        )}
      </div>
      <div className="animation-controls">
        <button className="btn btn-q btn-sm" type="button" disabled={safeIndex === 0} onClick={() => move(safeIndex - 1)}>← Previous</button>
        <button className="btn btn-p btn-sm" type="button" onClick={() => { if (!playing && safeIndex === tricks.length - 1) { setIndex(0); setRevealed(false); } setPlaying((v) => !v); }}>
          {playing ? "Pause" : safeIndex === tricks.length - 1 ? "Replay" : "Play"}
        </button>
        <button className="btn btn-q btn-sm" type="button" disabled={safeIndex === tricks.length - 1} onClick={() => move(safeIndex + 1)}>Next →</button>
      </div>
    </section>
  );
}

/** "Sure winners: 2 + 1 = 3" -> { label, value }; a plain phrase -> null. */
function splitNote(item: string): { label: string; value: string } | null {
  const m = item.match(/^([^:\n]{2,26}):[ \t]+(.+)$/);
  return m ? { label: m[1].trim(), value: m[2].trim() } : null;
}

/** The `table` scene's supporting lines, as a tidy label/value list rather
 *  than a row of wrapping chips. */
function TableNotes({ items }: { items: string[] }) {
  if (items.length === 0) return null;
  return (
    <dl className="animation-notes">
      {items.map((item, i) => {
        const parts = splitNote(item);
        return parts ? (
          <div className="animation-note" key={i}>
            <dt><Suited>{parts.label}</Suited></dt>
            <dd><Suited>{parts.value}</Suited></dd>
          </div>
        ) : (
          <div className="animation-note is-plain" key={i}>
            <dd><Suited>{item}</Suited></dd>
          </div>
        );
      })}
    </dl>
  );
}

function SceneVisual({ scene, revealed, onReveal }: { scene: AnimationScene; revealed: boolean; onReveal: () => void }) {
  if (scene.type === "table") {
    return <div className="animation-table-wrap">
      <div className="animation-table" aria-label="Bridge table">
        <span className={scene.focusSeat === "N" ? "focus" : ""}>N</span>
        <span className={scene.focusSeat === "W" ? "focus" : ""}>W</span>
        <i aria-hidden="true" />
        <span className={scene.focusSeat === "E" ? "focus" : ""}>E</span>
        <span className={scene.focusSeat === "S" ? "focus" : ""}>S</span>
      </div>
      <TableNotes items={scene.items} />
    </div>;
  }
  if (scene.type === "cards") {
    const perCard = Math.max(120, Math.floor((scene.durationSeconds * 1000) / Math.max(scene.items.length, 1)));
    return <div className="animation-cards">{scene.items.map((item, index) => {
      const card = parseCardString(item);
      return <span key={`${item}-${index}`} className={card ? "is-face" : ""} style={{ animationDelay: `${index * perCard}ms` }}>
        {card ? <img src={`/cards/${card.file}.svg`} alt={card.label} draggable={false} /> : <Suited>{item}</Suited>}
      </span>;
    })}</div>;
  }
  if (scene.type === "auction") {
    return <div className="animation-auction-grid" role="table" aria-label="Auction">
      <div className="auction-head">{["North", "East", "South", "West"].map((seat) => <span key={seat}>{seat}</span>)}</div>
      <div className="auction-calls">{scene.items.map((item, index) => <span key={`${item}-${index}`} style={{ animationDelay: `${index * 260}ms` }}><Suited>{item}</Suited></span>)}</div>
    </div>;
  }
  if (scene.type === "prompt") return <div className="animation-prompt">
    <button className="btn btn-q btn-sm" type="button" onClick={onReveal}>{revealed ? "Hide teaching point" : "Reveal teaching point"}</button>
    {revealed && <div className="animation-reveal"><strong><Suited>{scene.items[0] ?? ""}</Suited></strong><p><Suited>{scene.items[1] ?? ""}</Suited></p></div>}
  </div>;
  return <div className={`animation-symbol ${scene.type === "title" ? "opening" : ""}`}>{scene.type === "title" ? <Suited>♠ ♥ ♦ ♣</Suited> : "Think · explain · decide"}</div>;
}

export function AnimationPlayer({ document }: { document: AnimationDocument }) {
  const [index, setIndex] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [revealed, setRevealed] = useState(false);
  const safeIndex = Math.min(index, document.scenes.length - 1);
  const scene = document.scenes[safeIndex] ?? document.scenes[0];

  useEffect(() => {
    if (!playing || !scene || scene.type === "deal") return;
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
      <span className="lab">Scene {safeIndex + 1} of {document.scenes.length}{scene.type === "deal" ? " · walkthrough" : ""}</span>
      <h3><Suited>{scene.heading}</Suited></h3>
      <p><Suited>{scene.body}</Suited></p>
      {scene.type === "deal" && scene.deal
        ? <DealPlayback deal={scene.deal} />
        : <SceneVisual scene={scene} revealed={revealed} onReveal={() => setRevealed((value) => !value)} />}
      {scene.annotation && <aside><span className="lab">Instructor callout</span><p><Suited>{scene.annotation}</Suited></p></aside>}
    </div>
    <div className="animation-controls"><button className="btn btn-q btn-sm" type="button" disabled={safeIndex === 0} onClick={() => move(safeIndex - 1)}>← Previous</button><button className="btn btn-p btn-sm" type="button" onClick={() => { if (!playing && safeIndex === document.scenes.length - 1) { setIndex(0); setRevealed(false); } setPlaying((value) => !value); }}>{playing ? "Pause" : safeIndex === document.scenes.length - 1 ? "Replay" : "Play"}</button><button className="btn btn-q btn-sm" type="button" disabled={safeIndex === document.scenes.length - 1} onClick={() => move(safeIndex + 1)}>Next →</button></div>
  </section>;
}
