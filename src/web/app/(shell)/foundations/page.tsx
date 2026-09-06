"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { api, type FoundationConcept, type FoundationInteraction, type FoundationQuizResult } from "@/lib/api";
import { useSession } from "@/lib/session";
import { Suited } from "@/components/Suited";
import { FOUNDATION_GLOSSARY, GLOSSARY_TERM_COUNT } from "@/lib/foundationGlossary";

const SUIT_SYMBOL: Record<string, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
const FOUNDATION_GROUPS = [
  { title: "Start here", blurb: "The table, cards and first principles", from: 0, to: 5 },
  { title: "Learn bidding", blurb: "Build the auction one decision at a time", from: 5, to: 14 },
  { title: "Improve your game", blurb: "Plan, count and defend with purpose", from: 14, to: 23 },
  { title: "Competitive play", blurb: "Handle contested auctions", from: 23, to: 25 },
];
const RANK_LABEL = (rank: number) =>
  rank === 14 ? "A" : rank === 13 ? "K" : rank === 12 ? "Q" : rank === 11 ? "J" : String(rank);
const cardFile = (card: { suit: string; rank: number }) => `${RANK_LABEL(card.rank)}${card.suit}`;

type CheckFeedback = { correct: boolean; legal: boolean; explanation: string } | null;

function CardFace({ card, onClick, state }: {
  card: { suit: string; rank: number };
  onClick?: () => void;
  state?: "" | "right" | "wrong" | "illegal";
}) {
  const label = `${SUIT_SYMBOL[card.suit]} ${RANK_LABEL(card.rank)}`;
  const cls = `foundation-card-face${state ? ` is-${state}` : ""}`;
  const img = <img src={`/cards/${cardFile(card)}.svg`} alt="" draggable={false} />;
  return onClick
    ? <button type="button" className={cls} onClick={onClick} aria-label={label}>{img}</button>
    : <span className={cls} role="img" aria-label={label}>{img}</span>;
}

function InteractionCheck({ interaction, chosen, feedback, onPick }: {
  interaction: FoundationInteraction;
  chosen: number | null;
  feedback: CheckFeedback;
  onPick: (index: number) => void;
}) {
  // Style a picked option after grading: the illegal / not-taught / taught outcome.
  const state = (index: number): "" | "right" | "wrong" | "illegal" => {
    if (chosen !== index || !feedback) return "";
    return feedback.correct ? "right" : feedback.legal === false ? "illegal" : "wrong";
  };
  const cls = (index: number) => (chosen === index ? (feedback?.correct ? "correct" : "incorrect") : "");
  const trumpLabel = (t: "S" | "H" | "D" | "C" | null) => (t ? `${SUIT_SYMBOL[t]} trump` : "No trump");
  return (
    <section className="knowledge-check foundation-interaction">
      <span className="lab">Try it</span>
      <h3><Suited>{interaction.prompt}</Suited></h3>

      {interaction.mode === "pick_card" && (
        <div className="interaction-cards">
          {interaction.cards.map((card, index) => (
            <button key={cardFile(card)} type="button" className={`interaction-card ${cls(index)}`} onClick={() => onPick(index)}
              aria-label={`${SUIT_SYMBOL[card.suit]} ${RANK_LABEL(card.rank)}`}>
              <img src={`/cards/${cardFile(card)}.svg`} alt="" draggable={false} />
            </button>
          ))}
        </div>
      )}

      {interaction.mode === "pick_seat" && (
        <div className="interaction-seats">
          <span className="interaction-you">You: {interaction.you}</span>
          {interaction.options.map((seat, index) => (
            <button key={seat} type="button" className={`interaction-seat ${cls(index)}`} onClick={() => onPick(index)}>{seat}</button>
          ))}
        </div>
      )}

      {interaction.mode === "pick_target" && (
        <div className="interaction-targets">
          <span className="badge badge-k"><Suited>{interaction.label}</Suited></span>
          {interaction.targets.map((target, index) => (
            <button key={target} type="button" className={`interaction-target ${cls(index)}`} onClick={() => onPick(index)}>{target}</button>
          ))}
        </div>
      )}

      {interaction.mode === "trick_winner" && (
        <div className="foundation-mini-table" aria-label="A trick on the table">
          <span className="mini-trump">{trumpLabel(interaction.trump)}</span>
          <div className="mini-trick">
            {interaction.trick.map((play, index) => (
              <div key={index} className={`mini-play seat-${play.seat}`}>
                <span className="mini-seat">{play.seat}</span>
                <CardFace card={play.card} onClick={() => onPick(index)} state={state(index)} />
              </div>
            ))}
          </div>
        </div>
      )}

      {interaction.mode === "play_card" && (
        <div className="foundation-mini-table" aria-label="Your hand and the card led">
          <span className="mini-trump">{trumpLabel(interaction.trump)}</span>
          <div className="mini-led">
            {interaction.led
              ? <><span className="mini-seat">Led</span><CardFace card={interaction.led} /></>
              : <span className="mini-onlead">You are on lead</span>}
          </div>
          <div className="mini-hand">
            <span className="mini-seat">Your hand</span>
            <div className="mini-hand-cards">
              {interaction.hand.map((card, index) => (
                <CardFace key={cardFile(card)} card={card} onClick={() => onPick(index)} state={state(index)} />
              ))}
            </div>
          </div>
        </div>
      )}

      {feedback && (
        <p className={feedback.correct ? "feedback good" : "feedback"}>
          {feedback.correct ? "Correct. " : feedback.legal === false ? "Not legal. " : "Not quite. "}
          <Suited>{feedback.explanation}</Suited>
        </p>
      )}
    </section>
  );
}

// Section zero: a plain-language reference for the Bridge lexicon. Not graded,
// not tracked — always available from the top of the module list.
function GlossaryPanel() {
  return (
    <article className="foundation-lesson panel"><div className="panel-b foundation-glossary">
      <div className="spread"><span className="badge">Reference</span><span className="small dim">{GLOSSARY_TERM_COUNT} terms</span></div>
      <h2>Key terms</h2>
      <p className="foundation-summary">Every word you will meet across the essentials, in plain language. Skim it now, then come back whenever a term is unfamiliar — nothing here is tested.</p>
      {FOUNDATION_GLOSSARY.map((grp) => (
        <section key={grp.group} className="glossary-group">
          <h3>{grp.group}</h3>
          {grp.blurb && <p className="small dim">{grp.blurb}</p>}
          <dl>
            {grp.terms.map((t) => (
              <div key={t.term} className="glossary-entry">
                <dt><Suited>{t.term}</Suited></dt>
                <dd>
                  <Suited>{t.definition}</Suited>
                  {t.see?.length ? <span className="glossary-see"> See also: {t.see.join(", ")}.</span> : null}
                </dd>
              </div>
            ))}
          </dl>
        </section>
      ))}
    </div></article>
  );
}

// Mounted with key={concept.versionId} so switching concept starts it fresh.
function ConceptQuiz({ concept, onPassed }: { concept: FoundationConcept; onPassed: () => void }) {
  const quiz = concept.quiz ?? [];
  const [answers, setAnswers] = useState<Record<number, number>>({});
  const [result, setResult] = useState<FoundationQuizResult["result"] | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const answeredCount = quiz.filter((_, i) => answers[i] !== undefined).length;
  const allAnswered = answeredCount === quiz.length;
  const submit = async () => {
    setBusy(true); setErr(null);
    try {
      const r = await api.answerFoundationQuiz(concept.versionId, quiz.map((_, i) => answers[i]));
      setResult(r.result);
      if (r.result.passed) onPassed();
    } catch (e) { setErr(e instanceof Error ? e.message : "Couldn't grade that."); }
    finally { setBusy(false); }
  };
  // "Try again" keeps the answers you got right and clears the ones you missed,
  // so you only re-decide what you actually need to.
  const retry = () => {
    if (result) {
      setAnswers((a) => {
        const kept: Record<number, number> = {};
        result.results.forEach((r, i) => { if (r.correct && a[i] !== undefined) kept[i] = a[i]; });
        return kept;
      });
    }
    setResult(null);
  };

  return (
    <section className="knowledge-check foundation-quiz">
      <span className="lab">Check your understanding · {quiz.length} question{quiz.length === 1 ? "" : "s"} · answered {answeredCount}/{quiz.length}</span>
      {quiz.map((q, i) => {
        const picked = answers[i];
        const graded = result?.results[i];
        const unanswered = !result && picked === undefined;
        return (
          <div key={i} className={`foundation-quiz-q${unanswered ? " is-unanswered" : ""}`}>
            <p className="foundation-quiz-question"><b>{i + 1}.</b> <Suited>{q.question}</Suited></p>
            <div className="check-options">
              {q.options.map((opt, oi) => (
                <button
                  key={oi}
                  type="button"
                  disabled={busy || result !== null}
                  className={
                    graded
                      ? oi === graded.correctIndex ? "correct" : picked === oi ? "incorrect" : ""
                      : picked === oi ? "chosen" : ""
                  }
                  onClick={() => setAnswers((a) => ({ ...a, [i]: oi }))}
                >
                  <Suited>{opt}</Suited>
                </button>
              ))}
            </div>
            {graded && (
              <p className={graded.correct ? "feedback good" : "feedback"}>
                {graded.correct ? "Correct. " : "Not quite. "}<Suited>{graded.explanation}</Suited>
              </p>
            )}
          </div>
        );
      })}
      {err && <p className="feedback">{err}</p>}
      {result ? (
        <div className={result.passed ? "note note-k" : "note"}>
          <h4>{result.passed ? "Passed" : "Not yet"} — {result.score} / {result.total}</h4>
          <p className="small">
            {result.passed
              ? "This concept is marked complete. Review any you missed above."
              : `You need ${result.passMark} of ${result.total}. Re-read the sections above and try again.`}
          </p>
          {!result.passed && <button className="btn btn-q btn-sm" onClick={retry}>Try again — keeps your correct answers</button>}
        </div>
      ) : (
        <>
          <button className="btn btn-p" disabled={!allAnswered || busy} onClick={submit}>
            {busy ? "Checking…" : allAnswered ? "Submit answers" : `Answer all ${quiz.length} to check`}
          </button>
          {!allAnswered && answeredCount > 0 && <p className="small dim">Unanswered questions are outlined above.</p>}
        </>
      )}
    </section>
  );
}

export default function FoundationsPage() {
  const { hasRole } = useSession();
  const [concepts, setConcepts] = useState<FoundationConcept[]>([]);
  const [isPreview, setIsPreview] = useState(false);
  const [active, setActive] = useState(0);
  const [showGlossary, setShowGlossary] = useState(false);
  const [openGroup, setOpenGroup] = useState(0);
  const [lessonStage, setLessonStage] = useState<"watch" | "read" | "check">("watch");
  const [completed, setCompleted] = useState<string[]>([]);
  const [choice, setChoice] = useState<number | null>(null);
  const [feedback, setFeedback] = useState<CheckFeedback>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.foundations().then(({ concepts: loaded, progress, access }) => {
      setConcepts(loaded);
      setIsPreview(access.preview);
      const loadedIds = new Set(loaded.map((concept) => concept.versionId));
      const saved = progress.filter((item) => item.completedAt).map((item) => item.conceptVersionId);
      if (hasRole("learner")) setCompleted(saved.filter((id) => loadedIds.has(id)));
      else try {
        const local = JSON.parse(localStorage.getItem("bridgeguru-foundations") || "[]") as string[];
        setCompleted(local.filter((id) => loadedIds.has(id)));
      } catch { setCompleted([]); }
    }).catch((reason) => setError(reason instanceof Error ? reason.message : "Unable to load foundations."));
  }, [hasRole]);

  const lesson = concepts[active];
  const prerequisiteTitles = lesson?.prerequisiteVersionIds.map((versionId) => concepts.find((concept) => concept.versionId === versionId)?.title ?? versionId) ?? [];
  const isComplete = lesson ? completed.includes(lesson.versionId) : false;
  const progress = concepts.length ? Math.round((completed.length / concepts.length) * 100) : 0;
  const progressLabel = useMemo(() => completed.length === concepts.length && concepts.length ? "Foundations complete" : `${completed.length} of ${concepts.length} essentials complete`, [completed, concepts.length]);

  function selectModule(index: number) { setActive(index); setOpenGroup(Math.max(0, FOUNDATION_GROUPS.findIndex((group) => index >= group.from && index < group.to))); setLessonStage("watch"); setShowGlossary(false); setChoice(null); setFeedback(null); }
  function openGlossary() { setShowGlossary(true); setChoice(null); setFeedback(null); }
  function goToStage(stage: "watch" | "read" | "check") {
    setLessonStage(stage);
    if (stage === "read") {
      const written = document.getElementById("foundation-read") as HTMLDetailsElement | null;
      if (written) written.open = true;
    }
    document.getElementById(`foundation-${stage}`)?.scrollIntoView({ behavior: "smooth", block: "start" });
  }
  function markConceptComplete(versionId: string) {
    setCompleted((old) => {
      const next = old.includes(versionId) ? old : [...old, versionId];
      if (!hasRole("learner")) localStorage.setItem("bridgeguru-foundations", JSON.stringify(next));
      return next;
    });
  }
  async function answer(index: number) {
    if (!lesson) return;
    setChoice(index); setError(null);
    try {
      const result = await api.answerFoundation(lesson.versionId, index);
      setFeedback({ correct: result.correct, legal: result.legal, explanation: result.explanation });
      if (result.correct) markConceptComplete(lesson.versionId);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Unable to save that answer."); }
  }

  if (error && !lesson) return <div className="note"><h4>Foundations unavailable</h4><p className="small">{error}</p></div>;
  if (!lesson) return <p className="small dim">Loading reviewed foundations…</p>;

  return <>
    <div className="phead foundations-head">
      <div><span className="lab">Foundations</span><h1>Understand the game, one idea at a time</h1><p className="sub">The same reviewed content versions support your independent learning and your instructor&apos;s private teaching adaptations.</p></div>
      <div className="foundation-progress" aria-label={progressLabel}><span className="lab">{progressLabel}</span><div className="progress-track"><span style={{ width: `${progress}%` }} /></div><strong>{progress}%</strong></div>
    </div>
    {isPreview && (
      <div className="foundation-preview-note">
        <div><span className="lab">Free preview · 2 essentials</span><p>Learn the table and the cards here. Create a free learner account to unlock every Foundation module and keep your progress.</p></div>
        <div className="btn-row"><Link className="btn btn-p" href="/register/learner">Unlock all foundations</Link><Link className="btn btn-q" href="/auth">Sign in</Link></div>
      </div>
    )}
    <div className="foundations-layout">
      <nav className="foundation-nav" aria-label="Foundation modules">
        {!isPreview && <button className={showGlossary ? "foundation-nav-item active" : "foundation-nav-item"} onClick={openGlossary} aria-current={showGlossary ? "step" : undefined}><span className="foundation-index">00</span><span><b>Key terms</b><small>the words used in Bridge</small></span></button>}
        {FOUNDATION_GROUPS.map((group, groupIndex) => { const items = concepts.slice(group.from, Math.min(group.to, concepts.length)); if (!items.length) return null; const done = items.filter((item) => completed.includes(item.versionId)).length; const expanded = openGroup === groupIndex; return <section className="foundation-nav-group" key={group.title}><button className={expanded ? "foundation-group-toggle active" : "foundation-group-toggle"} onClick={() => setOpenGroup(groupIndex)} aria-expanded={expanded}><span><b>{group.title}</b><small>{group.blurb}</small></span><span>{done}/{items.length}</span></button>{expanded && items.map((item, offset) => { const index = group.from + offset; const on = !showGlossary && index === active; return <button key={item.versionId} className={on ? "foundation-nav-item active" : "foundation-nav-item"} onClick={() => selectModule(index)} aria-current={on ? "step" : undefined}><span className="foundation-index">{completed.includes(item.versionId) ? "✓" : String(index + 1).padStart(2, "0")}</span><span><b>{item.title}</b><small>{item.durationMinutes} min · {item.level}</small></span></button>; })}</section>; })}
      </nav>
      {showGlossary ? <GlossaryPanel /> : (
      <article className="foundation-lesson panel"><div className="panel-b">
        <div className="spread"><span className="badge">Essential {active + 1} of {concepts.length}</span><span className="small dim">{lesson.durationMinutes} min</span></div>
        {!!prerequisiteTitles.length && <p className="small dim">Builds on: {prerequisiteTitles.join(", ")}</p>}
        <h2>{lesson.title}</h2>
        <nav className="foundation-lesson-map" aria-label="Lesson sections">{(["watch", "read", "check"] as const).map((stage) => <button type="button" key={stage} className={lessonStage === stage ? "active" : ""} aria-current={lessonStage === stage ? "step" : undefined} onClick={() => goToStage(stage)}>{stage}</button>)}</nav>
        {lesson.video && (
          <figure className="foundation-video" id="foundation-watch">
            {/* key forces React to tear down and rebuild the element when the
                learner switches concept — without it the browser keeps the
                previous concept's buffered media and the new lesson opens on
                the wrong video, still playing. */}
            <video
              key={lesson.video}
              controls
              preload="metadata"
              playsInline
              onPlay={() => setLessonStage("watch")}
              onFocus={() => setLessonStage("watch")}
              poster={`/foundations/${lesson.video}.jpg`}
              aria-label={`Video lesson: ${lesson.title}`}
            >
              <source src={`/foundations/${lesson.video}.mp4`} type="video/mp4" />
              {/* Reached only if the browser cannot play MP4 at all; the text
                  version below carries the same teaching. */}
              Your browser can&apos;t play this video — the written version below covers the same ground.
            </video>
          </figure>
        )}
        {/* The written lesson. Collapsed by default when a video exists, since
            the video is then the primary route through the concept; open by
            default when there is none, so a concept without video reads
            exactly as it did before. Native <details> so it is keyboard
            accessible and findable by in-page search with no JS. */}
        <details className="foundation-text" id="foundation-read" open={!lesson.video} onToggle={(event) => { if (event.currentTarget.open) setLessonStage("read"); }}>
          <summary>{lesson.video ? "Read the written lesson" : "Written lesson"}</summary>
          <div className="foundation-text-body">
          <p className="foundation-summary"><Suited>{lesson.explanation}</Suited></p>
        {lesson.visual === "partnership_table" && <div className="bridge-table" aria-label="Bridge table seating diagram"><span className="seat north">N</span><span className="seat east">E</span><span className="seat south">S</span><span className="seat west">W</span><div><b>North–South</b><small>partners</small><b>East–West</b><small>partners</small></div></div>}
        {lesson.visual === "suits" && <div className="foundation-suits" aria-label="The four card suits"><span>♠<small>Spades</small></span><span className="red-suit">♥<small>Hearts</small></span><span className="red-suit">♦<small>Diamonds</small></span><span>♣<small>Clubs</small></span></div>}
        {!!lesson.snippets?.length && (
          <div className="foundation-snippets">
            {lesson.snippets.map((s) => (
              <div key={s.id} className="foundation-snippet">
                <h3>{s.heading}</h3>
                {s.body.split("\n\n").map((para, i) => <p key={i}><Suited>{para}</Suited></p>)}
              </div>
            ))}
          </div>
        )}
        <div className="learning-cue"><span className="lab">Worked example</span><p><Suited>{lesson.example}</Suited></p></div>
        <div className="note"><h4>Common misconception</h4><p className="small"><Suited>{lesson.misconception}</Suited></p></div>
        <details className="foundation-source"><summary>Content source and version</summary><p className="small dim">Reviewed source · {lesson.versionId}</p></details>
          </div>
        </details>
        <div id="foundation-check" onFocusCapture={() => setLessonStage("check")}>
        {lesson.interaction ? (
          <>
            <InteractionCheck interaction={lesson.interaction} chosen={choice} feedback={feedback} onPick={answer} />
            {!!lesson.quiz?.length && (
              <details className="foundation-more-quiz">
                <summary>Test yourself with {lesson.quiz.length} more questions</summary>
                <ConceptQuiz key={lesson.versionId} concept={lesson} onPassed={() => markConceptComplete(lesson.versionId)} />
              </details>
            )}
          </>
        ) : lesson.quiz?.length
          ? <ConceptQuiz key={lesson.versionId} concept={lesson} onPassed={() => markConceptComplete(lesson.versionId)} />
          : <section className="knowledge-check"><span className="lab">Quick check</span><h3><Suited>{lesson.knowledgeCheck.question}</Suited></h3><div className="check-options">{lesson.knowledgeCheck.options.map((option, index) => <button key={option} className={choice === index ? (feedback?.correct ? "correct" : "incorrect") : ""} onClick={() => answer(index)}><Suited>{option}</Suited></button>)}</div>{feedback && <p className={feedback.correct ? "feedback good" : "feedback"}>{feedback.correct ? "Correct. " : ""}<Suited>{feedback.explanation}</Suited></p>}</section>}
        </div>
        {error && <p className="feedback">{error}</p>}
        <div className="foundation-actions"><button className="btn btn-q" disabled={active === 0} onClick={() => selectModule(active - 1)}>Previous</button>{isPreview && active === concepts.length - 1 ? <Link className="btn btn-p" href="/register/learner">Unlock all foundations &rarr;</Link> : lesson.nextConceptVersionIds.length ? <button className="btn btn-p" disabled={!isComplete} onClick={() => { const next=concepts.findIndex((concept)=>concept.versionId===lesson.nextConceptVersionIds[0]); if(next>=0)selectModule(next); }}>Next essential &rarr;</button> : <Link className="btn btn-p" href="/learner-quiz">Find my level &rarr;</Link>}</div>
      </div></article>
      )}
    </div>
  </>;
}
