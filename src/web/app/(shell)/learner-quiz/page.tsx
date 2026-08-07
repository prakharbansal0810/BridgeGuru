"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type QuizQuestion, type QuizResult } from "@/lib/api";
import { LEVEL } from "@/lib/format";
import { useSession } from "@/lib/session";

// The placement quiz (observation from live testing: nothing stopped a
// true beginner from booking straight into a competitive-level class,
// since no one's actual level was ever assessed — only self-declared by
// instructors/hosts about themselves, never by a learner about their own
// play). Multiple-choice, auto-graded server-side; see
// lib/server/learnerQuiz/service.ts for the scoring and why this is a
// quiz rather than an interactive deal (scope decision, not a shortcut).
export default function LearnerQuizPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading: sessionLoading, refresh } = useSession();
  const isLearner = hasRole("learner");
  const [questions, setQuestions] = useState<QuizQuestion[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [result, setResult] = useState<QuizResult | null>(null);

  useEffect(() => {
    if (!sessionLoading && (!isSignedIn || !isLearner)) router.replace("/auth");
  }, [sessionLoading, isSignedIn, isLearner, router]);

  useEffect(() => {
    if (isLearner) api.quizQuestions().then(setQuestions, setError);
  }, [isLearner]);

  function choose(questionId: string, index: number) {
    setAnswers((prev) => ({ ...prev, [questionId]: index }));
  }

  async function submit() {
    setSubmitError(null);
    setBusy(true);
    try {
      const r = await api.submitQuiz(answers);
      setResult(r);
      await refresh();
    } catch (err) {
      setSubmitError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!isLearner) return null;
  if (error) return <ErrorPanel error={error} />;

  if (result) {
    return (
      <>
        <div className="phead">
          <span className="lab">Placement quiz</span>
          <h1>You&rsquo;re classified as {LEVEL[result.level] || result.level}</h1>
        </div>
        <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)" }}>
          <h4>
            {result.score} / {result.total} correct
          </h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Instructors can see this when you book, so classes match what you&rsquo;re actually ready for.
          </p>
        </div>
        <div className="row" style={{ gap: "var(--s2)", marginTop: "var(--s4)" }}>
          <Link href="/find-instructor" className="btn btn-p">
            Find an instructor &rarr;
          </Link>
          <button className="btn btn-q" onClick={() => setResult(null)}>
            Retake the quiz
          </button>
        </div>
      </>
    );
  }

  const allAnswered = questions !== null && questions.every((q) => answers[q.id] !== undefined);

  return (
    <>
      <div className="phead">
        <span className="lab">Placement quiz</span>
        <h1>Find your level</h1>
        <p className="sub">
          {questions ? questions.length : "…"} quick questions on rules, bidding, and scoring — there&rsquo;s no
          time limit, and you can retake it any time.
        </p>
      </div>
      {questions === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : (
        <>
          {questions.map((q, i) => (
            <div className="panel" style={{ marginBottom: "var(--s3)" }} key={q.id}>
              <div className="panel-b">
                <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                  {i + 1}. {q.question}
                </span>
                {q.options.map((opt, oi) => (
                  <label className="chk" key={oi}>
                    <input
                      type="radio"
                      name={q.id}
                      checked={answers[q.id] === oi}
                      onChange={() => choose(q.id, oi)}
                    />
                    {opt}
                  </label>
                ))}
              </div>
            </div>
          ))}
          {submitError && (
            <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s2)" }}>
              {submitError}
            </p>
          )}
          <button className="btn btn-p" disabled={busy || !allAnswered} onClick={submit}>
            {allAnswered ? "See my level →" : `Answer all ${questions.length} questions to continue`}
          </button>
        </>
      )}
    </>
  );
}
