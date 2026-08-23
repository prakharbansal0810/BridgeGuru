"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type FoundationConcept } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function FoundationsPage() {
  const { hasRole } = useSession();
  const [concepts, setConcepts] = useState<FoundationConcept[]>([]);
  const [active, setActive] = useState(0);
  const [completed, setCompleted] = useState<string[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<{ correct: boolean; explanation: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.foundations().then(({ concepts: loaded, progress }) => {
      setConcepts(loaded);
      const saved = progress.filter((item) => item.completedAt).map((item) => item.conceptVersionId);
      if (hasRole("learner")) setCompleted(saved);
      else try { setCompleted(JSON.parse(localStorage.getItem("bridgeguru-foundations") || "[]")); } catch { setCompleted([]); }
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load foundations."));
  }, [hasRole]);

  const lesson = concepts[active];
  const prerequisiteTitles = lesson?.prerequisiteVersionIds.map((versionId) => concepts.find((concept) => concept.versionId === versionId)?.title ?? versionId) ?? [];
  const isComplete = lesson ? completed.includes(lesson.versionId) : false;
  const progress = concepts.length ? Math.round((completed.length / concepts.length) * 100) : 0;
  const progressLabel = useMemo(() => completed.length === concepts.length && concepts.length ? "Foundations complete" : `${completed.length} of ${concepts.length} essentials complete`, [completed, concepts.length]);

  function selectModule(index: number) { setActive(index); setChoice(null); setFeedback(null); }
  async function answer(index: number) {
    if (!lesson) return;
    setChoice(index); setError(null);
    try {
      const result = await api.answerFoundation(lesson.versionId, index);
      setFeedback({ correct: result.correct, explanation: result.explanation });
      if (result.correct) setCompleted((old) => {
        const next = old.includes(lesson.versionId) ? old : [...old, lesson.versionId];
        if (!hasRole("learner")) localStorage.setItem("bridgeguru-foundations", JSON.stringify(next));
        return next;
      });
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save that answer."); }
  }

  if (error && !lesson) return <div className="note"><h4>Foundations unavailable</h4><p className="small">{error}</p></div>;
  if (!lesson) return <p className="small dim">Loading reviewed foundations…</p>;

  return <>
    <div className="phead foundations-head">
      <div><span className="lab">Bridge foundations</span><h1>Understand the game, one idea at a time</h1><p className="sub">The same reviewed content versions support your independent learning and your instructor&apos;s private teaching adaptations.</p></div>
      <div className="foundation-progress" aria-label={progressLabel}><span className="lab">{progressLabel}</span><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong></div>
    </div>
    <div className="foundations-layout">
      <nav className="foundation-nav" aria-label="Foundation modules">
        {concepts.map((item, index) => <button key={item.versionId} className={index === active ? "foundation-nav-item active" : "foundation-nav-item"} onClick={() => selectModule(index)} aria-current={index === active ? "step" : undefined}><span className="foundation-index">{completed.includes(item.versionId) ? "✓" : String(index + 1).padStart(2, "0")}</span><span><b>{item.title}</b><small>{item.durationMinutes} min · {item.level}</small></span></button>)}
      </nav>
      <article className="foundation-lesson panel"><div className="panel-b">
        <div className="spread"><span className="badge">Reviewed · {lesson.versionId}</span><span className="small dim">{lesson.durationMinutes} min</span></div>
        {!!prerequisiteTitles.length && <p className="small dim">Builds on: {prerequisiteTitles.join(", ")}</p>}
        <h2>{lesson.title}</h2><p className="foundation-summary">{lesson.explanation}</p>
        {lesson.visual === "partnership_table" && <div className="bridge-table" aria-label="Bridge table seating diagram"><span className="seat north">N</span><span className="seat east">E</span><span className="seat south">S</span><span className="seat west">W</span><div><b>North–South</b><small>partners</small><b>East–West</b><small>partners</small></div></div>}
        {lesson.visual === "suits" && <div className="foundation-suits" aria-label="The four card suits"><span>♠<small>Spades</small></span><span className="red-suit">♥<small>Hearts</small></span><span className="red-suit">♦<small>Diamonds</small></span><span>♣<small>Clubs</small></span></div>}
        <div className="learning-cue"><span className="lab">Worked example</span><p>{lesson.example}</p></div>
        <div className="note"><h4>Common misconception</h4><p className="small">{lesson.misconception}</p></div>
        <section className="knowledge-check"><span className="lab">Quick check</span><h3>{lesson.knowledgeCheck.question}</h3><div className="check-options">{lesson.knowledgeCheck.options.map((option, index) => <button key={option} className={choice === index ? (feedback?.correct ? "correct" : "incorrect") : ""} onClick={() => answer(index)}>{option}</button>)}</div>{feedback && <p className={feedback.correct ? "feedback good" : "feedback"}>{feedback.correct ? "Correct. " : ""}{feedback.explanation}</p>}</section>
        {error && <p className="feedback">{error}</p>}
        <div className="foundation-actions"><button className="btn btn-q" disabled={active === 0} onClick={() => selectModule(active - 1)}>Previous</button>{lesson.nextConceptVersionIds.length ? <button className="btn btn-p" disabled={!isComplete} onClick={() => { const next=concepts.findIndex((concept)=>concept.versionId===lesson.nextConceptVersionIds[0]); if(next>=0)selectModule(next); }}>Next essential &rarr;</button> : <Link className="btn btn-p" href="/learner-quiz">Find my level &rarr;</Link>}</div>
      </div></article>
    </div>
  </>;
}
