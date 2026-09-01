"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type ClassNoteView } from "@/lib/api";
import { useSession } from "@/lib/session";

export default function ClassNotesPage() {
  return <Suspense><Inner /></Suspense>;
}

function Editor({ note, onSaved }: { note: ClassNoteView; onSaved: (n: ClassNoteView) => void }) {
  const [summary, setSummary] = useState(note.summary);
  const [discussion, setDiscussion] = useState(note.discussionPoints.join("\n"));
  const [learnings, setLearnings] = useState(note.learnings.join("\n"));
  const [actions, setActions] = useState(note.actionItems.map((a) => a.text).join("\n"));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [savedAt, setSavedAt] = useState<string | null>(null);

  const save = (publish: boolean) => {
    setBusy(true);
    setError(null);
    api
      .saveClassNote(note.instructorId, note.slotIndex, note.date, {
        summary,
        discussionPoints: discussion,
        learnings,
        actionItems: actions.split("\n").map((t) => t.trim()).filter(Boolean).map((text) => ({ text })),
        published: publish,
      })
      .then((n) => { onSaved(n); setSavedAt(new Date().toLocaleTimeString()); }, setError)
      .finally(() => setBusy(false));
  };

  return (
    <>
      <section className="panel panel-b cnote-edit">
        <label className="field-label">
          <span className="lab">Summary</span>
          <input className="field" value={summary} maxLength={4000} placeholder="One line: what this class covered"
            onChange={(e) => setSummary(e.target.value)} />
        </label>
        <label className="field-label">
          <span className="lab">Points discussed <span className="dim small">— one per line</span></span>
          <textarea className="field" rows={6} value={discussion} placeholder={"Opening leads against notrump\nWhen to hold up an ace\n…"}
            onChange={(e) => setDiscussion(e.target.value)} />
        </label>
        <label className="field-label">
          <span className="lab">Learning / takeaways <span className="dim small">— one per line</span></span>
          <textarea className="field" rows={5} value={learnings} placeholder={"Fourth-best from length, top of a sequence\n…"}
            onChange={(e) => setLearnings(e.target.value)} />
        </label>
        <label className="field-label">
          <span className="lab">Action items <span className="dim small">— one per line</span></span>
          <textarea className="field" rows={4} value={actions} placeholder={"Play 10 defence-trainer hands before next week\nRe-read the hold-up section\n…"}
            onChange={(e) => setActions(e.target.value)} />
        </label>
        {error != null && <ErrorPanel error={error} />}
        <div className="btn-row">
          <button className="btn btn-q" disabled={busy} onClick={() => save(false)}>Save draft</button>
          <button className="btn btn-p" disabled={busy} onClick={() => save(true)}>
            {note.published ? "Save & keep visible" : "Save & publish to learners"}
          </button>
          {savedAt && <span className="small dim">saved {savedAt}{note.published ? " · visible to learners" : " · draft"}</span>}
        </div>
      </section>
      <p className="small dim">Learners in this class see the notes once you publish. You can keep editing after publishing.</p>
    </>
  );
}

function ReadView({ note }: { note: ClassNoteView }) {
  if (!note.exists || (!note.summary && !note.discussionPoints.length && !note.learnings.length && !note.actionItems.length)) {
    return <section className="panel panel-b"><p className="dim">No notes for this class yet. Your instructor adds them after the session.</p></section>;
  }
  return (
    <>
      {note.summary && <section className="panel panel-b"><p className="cnote-summary">{note.summary}</p></section>}
      {note.discussionPoints.length > 0 && (
        <section className="panel panel-b">
          <span className="lab">Points discussed</span>
          <ul className="cnote-list">{note.discussionPoints.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
      )}
      {note.learnings.length > 0 && (
        <section className="panel panel-b">
          <span className="lab">Key takeaways</span>
          <ul className="cnote-list">{note.learnings.map((p, i) => <li key={i}>{p}</li>)}</ul>
        </section>
      )}
      {note.actionItems.length > 0 && (
        <section className="panel panel-b">
          <span className="lab">Action items</span>
          <ul className="cnote-list cnote-actions">{note.actionItems.map((a, i) => <li key={i}>{a.text}</li>)}</ul>
        </section>
      )}
      {note.updatedAt && <p className="small dim">Updated {new Date(note.updatedAt).toLocaleString()}</p>}
    </>
  );
}

function Inner() {
  const router = useRouter();
  const params = useSearchParams();
  const { isSignedIn, loading } = useSession();
  const instr = params.get("instr");
  const slot = params.get("slot");
  const date = params.get("date");

  const [note, setNote] = useState<ClassNoteView | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    if (!instr || slot === null || !date) { setError(new Error("This link isn't valid.")); return; }
    api.classNote(instr, +slot, date).then(setNote, setError);
  }, [instr, slot, date]);

  useEffect(() => { if (!loading && !isSignedIn) router.replace("/auth"); }, [loading, isSignedIn, router]);
  useEffect(() => {
    if (!isSignedIn) return;
    // load() may setError synchronously for a malformed link — defer a tick
    // so it isn't a render-triggered cascade (same pattern as join-class).
    void Promise.resolve().then(load);
  }, [isSignedIn, load]);

  if (!isSignedIn) return null;

  const back = <Link className="btn btn-s btn-sm" href={note?.canEdit ? "/instructor-dashboard" : "/learner-dashboard"}>← Dashboard</Link>;

  return (
    <>
      <div className="phead">
        <span className="lab">Class notes</span>
        <h1>{note?.subject ?? "Class notes"}</h1>
        {note && <p className="sub">{note.canEdit ? "What was covered, the takeaways, and what to do before next time." : "Your instructor's notes from this class — refer back any time."}</p>}
      </div>
      {error != null && <ErrorPanel error={error} />}
      {!note ? <p className="small dim">Loading…</p> : note.canEdit ? <Editor note={note} onSaved={setNote} /> : <ReadView note={note} />}
      {back}
    </>
  );
}
