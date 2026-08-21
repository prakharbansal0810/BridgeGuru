"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

const MODULES = [
  { id: "partnership", number: "01", title: "The table and partnership", time: "3 min", summary: "Four players sit at North, East, South and West. North–South and East–West form two partnerships.", cue: "Your partner sits opposite you. Every decision contributes to a shared result.", check: "Who is North's partner?", options: ["East", "South", "West"], answer: 1 },
  { id: "cards", number: "02", title: "Suits, ranks and the deal", time: "4 min", summary: "A Bridge deck has 52 cards across four suits. Each player receives 13 cards; Ace is high, followed by King, Queen and Jack.", cue: "♠ Spades and ♣ Clubs are black. ♥ Hearts and ♦ Diamonds are red.", check: "How many cards does each player receive?", options: ["10", "12", "13"], answer: 2 },
  { id: "auction", number: "03", title: "The auction and contract", time: "5 min", summary: "Players bid clockwise to describe their hands and compete for the contract. The final bid names the number of tricks above six and the trump suit—or no-trump.", cue: "A contract of 3NT asks the declaring side to win nine tricks: six base tricks plus three.", check: "How many tricks are required in a 4♠ contract?", options: ["4", "10", "13"], answer: 1 },
  { id: "play", number: "04", title: "Declarer, dummy and tricks", time: "5 min", summary: "After the opening lead, declarer's partner places the dummy hand face up. Declarer chooses cards from both hands while each defender plays their own cards.", cue: "A trick contains one card from each player. The highest card of the suit led wins unless a trump is played.", check: "Who chooses cards from the dummy?", options: ["Declarer", "Dummy", "Opening leader"], answer: 0 },
  { id: "follow", number: "05", title: "Following suit", time: "4 min", summary: "If you hold a card in the suit that was led, you must play that suit. If you cannot follow suit, you may discard another suit or play a trump.", cue: "Before choosing a card, ask: can I follow the suit led? This is the first legality check on every trick.", check: "Hearts are led and you hold a heart. What must you do?", options: ["Play any card", "Play a heart", "Play a trump"], answer: 1 },
] as const;

export default function FoundationsPage() {
  const [active, setActive] = useState(0);
  const [completed, setCompleted] = useState<string[]>([]);
  const [choice, setChoice] = useState<number | null>(null);

  useEffect(() => {
    const restore = window.setTimeout(() => {
      try { setCompleted(JSON.parse(localStorage.getItem("bridgeguru-foundations") || "[]")); } catch { /* start clean */ }
    }, 0);
    return () => window.clearTimeout(restore);
  }, []);

  const lesson = MODULES[active];
  const isComplete = completed.includes(lesson.id);
  const progress = Math.round((completed.length / MODULES.length) * 100);
  const feedback = choice === null ? null : choice === lesson.answer;
  const progressLabel = useMemo(() => completed.length === MODULES.length ? "Foundations complete" : `${completed.length} of ${MODULES.length} essentials complete`, [completed]);

  function selectModule(index: number) { setActive(index); setChoice(null); }
  function answer(index: number) {
    setChoice(index);
    if (index === lesson.answer && !isComplete) {
      const next = [...completed, lesson.id];
      setCompleted(next);
      localStorage.setItem("bridgeguru-foundations", JSON.stringify(next));
    }
  }

  return (
    <>
      <div className="phead foundations-head">
        <div><span className="lab">Bridge foundations</span><h1>Understand the game, one idea at a time</h1><p className="sub">A concise, interactive introduction to the concepts you need before your first guided hand.</p></div>
        <div className="foundation-progress" aria-label={progressLabel}><span className="lab">{progressLabel}</span><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong></div>
      </div>
      <div className="foundations-layout">
        <nav className="foundation-nav" aria-label="Foundation modules">
          {MODULES.map((item, index) => <button key={item.id} className={index === active ? "foundation-nav-item active" : "foundation-nav-item"} onClick={() => selectModule(index)} aria-current={index === active ? "step" : undefined}><span className="foundation-index">{completed.includes(item.id) ? "✓" : item.number}</span><span><b>{item.title}</b><small>{item.time}</small></span></button>)}
        </nav>
        <article className="foundation-lesson panel">
          <div className="panel-b">
            <div className="spread"><span className="badge">Essential {lesson.number}</span><span className="small dim">{lesson.time}</span></div>
            <h2>{lesson.title}</h2><p className="foundation-summary">{lesson.summary}</p>
            {lesson.id === "partnership" && <div className="bridge-table" aria-label="Bridge table seating diagram"><span className="seat north">N</span><span className="seat east">E</span><span className="seat south">S</span><span className="seat west">W</span><div><b>North–South</b><small>partners</small><b>East–West</b><small>partners</small></div></div>}
            {lesson.id === "cards" && <div className="foundation-suits" aria-label="The four card suits"><span>♠<small>Spades</small></span><span className="red-suit">♥<small>Hearts</small></span><span className="red-suit">♦<small>Diamonds</small></span><span>♣<small>Clubs</small></span></div>}
            <div className="learning-cue"><span className="lab">Learning cue</span><p>{lesson.cue}</p></div>
            <section className="knowledge-check"><span className="lab">Quick check</span><h3>{lesson.check}</h3><div className="check-options">{lesson.options.map((option, index) => <button key={option} className={choice === index ? (feedback ? "correct" : "incorrect") : ""} onClick={() => answer(index)}>{option}</button>)}</div>{feedback === true && <p className="feedback good">Correct. You have completed this essential.</p>}{feedback === false && <p className="feedback">Not quite. Revisit the explanation and try again.</p>}</section>
            <div className="foundation-actions"><button className="btn btn-q" disabled={active === 0} onClick={() => selectModule(active - 1)}>Previous</button>{active < MODULES.length - 1 ? <button className="btn btn-p" disabled={!isComplete} onClick={() => selectModule(active + 1)}>Next essential &rarr;</button> : <Link className="btn btn-p" href="/learner-quiz">Find my level &rarr;</Link>}</div>
          </div>
        </article>
      </div>
    </>
  );
}
