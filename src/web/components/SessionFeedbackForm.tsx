"use client";

import { useState, type FormEvent } from "react";
import {
  api,
  type LearnerOccurrence,
  type RenewalIntent,
  type SessionConfidenceChange,
  type SessionFeedback,
  type SessionPace,
} from "@/lib/api";

const CONFIDENCE_OPTIONS: [SessionConfidenceChange, string][] = [
  ["higher", "More confident"],
  ["unchanged", "About the same"],
  ["lower", "Less confident"],
];
const PACE_OPTIONS: [SessionPace, string][] = [
  ["about_right", "About right"],
  ["too_slow", "Too slow"],
  ["too_fast", "Too fast"],
];
const RENEWAL_OPTIONS: [RenewalIntent, string][] = [
  ["likely", "Likely"],
  ["maybe", "Maybe"],
  ["not_ready", "Too early to say"],
  ["unlikely", "Unlikely"],
];

function optionLabel<T extends string>(options: [T, string][], value: T): string {
  return options.find(([key]) => key === value)?.[1] ?? value;
}

export function SessionFeedbackForm({
  occurrence,
  onSaved,
}: {
  occurrence: LearnerOccurrence;
  onSaved: (feedback: SessionFeedback) => void;
}) {
  const initial = occurrence.feedback;
  const [editing, setEditing] = useState(!initial);
  const [rating, setRating] = useState(initial?.rating ?? 5);
  const [confidenceChange, setConfidenceChange] = useState<SessionConfidenceChange>(initial?.confidenceChange ?? "higher");
  const [pace, setPace] = useState<SessionPace>(initial?.pace ?? "about_right");
  const [renewalIntent, setRenewalIntent] = useState<RenewalIntent>(initial?.renewalIntent ?? "not_ready");
  const [note, setNote] = useState(initial?.note ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function restoreSavedValues() {
    const saved = occurrence.feedback;
    if (!saved) return;
    setRating(saved.rating);
    setConfidenceChange(saved.confidenceChange);
    setPace(saved.pace);
    setRenewalIntent(saved.renewalIntent);
    setNote(saved.note);
    setError(null);
  }

  function beginEditing() {
    restoreSavedValues();
    setEditing(true);
  }

  function cancelEditing() {
    restoreSavedValues();
    setEditing(false);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const saved = await api.submitSessionFeedback(
        occurrence.bookingId,
        occurrence.slotIndex,
        occurrence.date,
        { rating, confidenceChange, pace, renewalIntent, note },
      );
      onSaved(saved);
      setEditing(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unable to save feedback.");
    } finally {
      setBusy(false);
    }
  }

  if (!editing && occurrence.feedback) {
    return (
      <div className="note note-k" style={{ marginTop: "var(--s3)" }}>
        <div className="spread">
          <div>
            <h4>Your session feedback</h4>
            <p className="small">
              {occurrence.feedback.rating}/5 · {optionLabel(CONFIDENCE_OPTIONS, occurrence.feedback.confidenceChange)} · {optionLabel(PACE_OPTIONS, occurrence.feedback.pace)}
            </p>
            <p className="small muted">Continue after this term: {optionLabel(RENEWAL_OPTIONS, occurrence.feedback.renewalIntent)}</p>
          </div>
          <button className="btn btn-q btn-sm" type="button" onClick={beginEditing}>Edit</button>
        </div>
        {occurrence.feedback.note && <p className="small" style={{ marginTop: "var(--s2)" }}>{occurrence.feedback.note}</p>}
      </div>
    );
  }

  return (
    <form className="note" style={{ marginTop: "var(--s3)" }} onSubmit={submit}>
      <span className="lab">After this session</span>
      <h4>Help shape your next lesson</h4>
      <p className="small muted">Your answers and note are shared with this instructor. Founder reporting uses only aggregate signals.</p>
      <label className="field">
        <span className="lab">Overall session</span>
        <select value={rating} disabled={busy} onChange={(event) => setRating(Number(event.target.value))}>
          {[5, 4, 3, 2, 1].map((value) => <option key={value} value={value}>{value} / 5</option>)}
        </select>
      </label>
      <label className="field">
        <span className="lab">Confidence after the class</span>
        <select value={confidenceChange} disabled={busy} onChange={(event) => setConfidenceChange(event.target.value as SessionConfidenceChange)}>
          {CONFIDENCE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="lab">Teaching pace</span>
        <select value={pace} disabled={busy} onChange={(event) => setPace(event.target.value as SessionPace)}>
          {PACE_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="lab">Would you continue after this term?</span>
        <select value={renewalIntent} disabled={busy} onChange={(event) => setRenewalIntent(event.target.value as RenewalIntent)}>
          {RENEWAL_OPTIONS.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
        </select>
      </label>
      <label className="field">
        <span className="lab">Note for your instructor · optional</span>
        <textarea rows={3} maxLength={1000} value={note} disabled={busy} onChange={(event) => setNote(event.target.value)} />
      </label>
      <div className="btn-row">
        <button className="btn btn-p btn-sm" disabled={busy} type="submit">{busy ? "Saving…" : "Save feedback →"}</button>
        {occurrence.feedback && <button className="btn btn-q btn-sm" disabled={busy} type="button" onClick={cancelEditing}>Cancel</button>}
      </div>
      {error && <p className="feedback">{error}</p>}
    </form>
  );
}
