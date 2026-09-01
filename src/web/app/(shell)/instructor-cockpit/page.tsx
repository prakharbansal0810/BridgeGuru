"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type CockpitLearnerDetail, type CockpitRoster } from "@/lib/api";
import { useSession } from "@/lib/session";

const PILLAR_LABEL: Record<"declarer" | "defence", string> = { declarer: "Declarer play", defence: "Defence" };

function ago(iso: string | null): string {
  if (!iso) return "no activity";
  const days = Math.floor((Date.now() - new Date(iso).getTime()) / 86400000);
  if (days <= 0) return "active today";
  if (days === 1) return "yesterday";
  if (days < 14) return `${days}d ago`;
  return `${Math.floor(days / 7)}w ago`;
}

function AssignRow({
  slug,
  label,
  tricksBled,
  occurrences,
  onSend,
}: {
  slug: string;
  label: string;
  tricksBled: number;
  occurrences: number;
  onSend: (theme: string, note: string) => Promise<void>;
}) {
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  return (
    <li className="cockpit-assign">
      <div className="cockpit-assign-head">
        <div>
          <strong>{label}</strong>
          <span className="small dim"> · {tricksBled} trick{tricksBled === 1 ? "" : "s"} bled · {occurrences}×</span>
        </div>
        {done ? (
          <span className="badge badge-a">✓ sent</span>
        ) : (
          <button className="btn btn-q btn-sm" onClick={() => setOpen((o) => !o)}>
            {open ? "Cancel" : "Assign a drill"}
          </button>
        )}
      </div>
      {open && !done && (
        <div className="cockpit-assign-form">
          <label className="lab" htmlFor={`note-${slug}`}>Note the student sees in the replay (optional)</label>
          <textarea
            id={`note-${slug}`}
            className="field"
            rows={2}
            maxLength={400}
            value={note}
            placeholder="e.g. Watch which hand you lead from here."
            onChange={(e) => setNote(e.target.value)}
          />
          <button
            className="btn btn-p btn-sm"
            disabled={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onSend(slug, note);
                setDone(true);
              } finally {
                setBusy(false);
              }
            }}
          >
            {busy ? "Sending…" : "Send drill →"}
          </button>
        </div>
      )}
    </li>
  );
}

export default function InstructorCockpitPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [roster, setRoster] = useState<CockpitRoster | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<CockpitLearnerDetail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [detailErr, setDetailErr] = useState<unknown>(null);

  const loadRoster = useCallback(() => api.instructorCockpit().then(setRoster, setError), []);
  const fetchDetail = useCallback(
    (id: string) => api.instructorCockpitLearner(id).then(setDetail, setDetailErr),
    [],
  );
  const pick = useCallback((id: string) => {
    setSelected(id);
    setDetail(null);
    setDetailErr(null);
  }, []);

  useEffect(() => { if (!loading && !hasRole("instructor")) router.replace("/register/instructor"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("instructor")) void loadRoster(); }, [hasRole, loadRoster]);
  useEffect(() => { if (selected) void fetchDetail(selected); }, [selected, fetchDetail]);

  // Open straight to one student via ?student=<id> (e.g. a link from elsewhere) —
  // a one-shot read of the URL on mount, same pattern as the other pages that
  // seed state from the query string.
  useEffect(() => {
    if (!hasRole("instructor")) return;
    const id = new URLSearchParams(window.location.search).get("student");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (id) pick(id);
  }, [hasRole, pick]);

  const send = useCallback(async (theme: string, note: string) => {
    if (!selected) return;
    await api.sendCockpitDrill(selected, theme, note.trim() || undefined);
    void fetchDetail(selected);
    void loadRoster();
  }, [selected, fetchDetail, loadRoster]);

  if (!hasRole("instructor")) return null;
  if (error) return <ErrorPanel error={error} />;
  if (!roster) return <p className="cockpit-placeholder">Loading your students…</p>;

  return (
    <>
      <div className="phead">
        <span className="lab">Students</span>
        <h1>Your students, at a glance</h1>
        <p className="sub">
          Review progress, principles due, speed-drill best and last activity for every active student. Open one
          for the full weakness profile — pick a weakness, add a note, and a fresh targeted hand lands in their game.
        </p>
        <Link className="btn btn-q btn-sm" href="/instructor-dashboard" style={{ marginTop: "var(--s3)" }}>← Overview</Link>
      </div>

      {roster.students.length === 0 ? (
        <div className="panel panel-b">
          <p>No active students yet.</p>
          <p className="small dim">Once a learner books you, their weakness profile shows up here.</p>
        </div>
      ) : (
        <div className="cockpit-layout">
          <nav className="cockpit-roster">
            {roster.students.map((s) => (
              <button
                key={s.learnerId}
                className={`cockpit-student${selected === s.learnerId ? " is-active" : ""}`}
                onClick={() => pick(s.learnerId)}
              >
                <strong>{s.name}</strong>
                <span className="cockpit-student-stats small dim">
                  <span>{s.principlesKnown}/{roster.totalPrinciples} known</span>
                  {s.reviewsDue > 0 && <span className="cockpit-due">{s.reviewsDue} due</span>}
                  {s.rushBest > 0 && <span>speed {s.rushBest}</span>}
                  {s.drillsSent > 0 && <span>{s.drillsCompleted}/{s.drillsSent} drills</span>}
                </span>
                <span className="small dim">{ago(s.lastActive)}</span>
              </button>
            ))}
          </nav>

          <section className="cockpit-detail">
            {!selected ? (
              <p className="cockpit-placeholder">Pick a student on the left to see their weaknesses.</p>
            ) : detailErr ? (
              <ErrorPanel error={detailErr} />
            ) : !detail ? (
              <p className="cockpit-placeholder">Measuring their game…</p>
            ) : (
              <>
                <div className="cockpit-detail-head">
                  <h2>{detail.name}</h2>
                  <Link className="btn btn-q btn-sm" href={`/instructor-learners/${encodeURIComponent(detail.learnerId)}`}>Full learning context →</Link>
                </div>

                <div className="cockpit-stats">
                  <div><b>{detail.profile.cardPlay.totalTricksBled}</b><span>tricks bled</span></div>
                  <div><b>{detail.profile.cardPlay.dealsAnalysed}</b><span>deals analysed</span></div>
                  <div><b>{detail.profile.cardPlay.themes.length}</b><span>named weaknesses</span></div>
                </div>

                {detail.assignable.length > 0 ? (
                  <>
                    <span className="lab">Assign a targeted drill</span>
                    <ul className="cockpit-assigns">
                      {detail.assignable.map((t) => (
                        <AssignRow key={t.slug} {...t} onSend={send} />
                      ))}
                    </ul>
                  </>
                ) : (
                  <p className="small dim">
                    No auto-detected weakness here has a generated drill yet. Their full themes are below.
                  </p>
                )}

                {detail.sent.length > 0 && (
                  <>
                    <span className="lab" style={{ marginTop: "var(--s4)", display: "block" }}>Drills you&apos;ve sent</span>
                    <ul className="cockpit-sent">
                      {detail.sent.map((d) => (
                        <li key={d.assignmentId}>
                          <span>{d.title}</span>
                          <span className={`small ${d.status === "completed" ? "ok" : "dim"}`}>
                            {d.status === "completed" ? "✓ done" : d.status}
                          </span>
                          {d.coachNote && <span className="small dim cockpit-sent-note">“{d.coachNote}”</span>}
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {detail.assignedPuzzles.length > 0 && (
                  <>
                    <span className="lab" style={{ marginTop: "var(--s4)", display: "block" }}>Puzzles you&apos;ve assigned</span>
                    <ul className="cockpit-sent">
                      {detail.assignedPuzzles.map((p) => (
                        <li key={p.slug}>
                          <a href={`/puzzle/${p.slug}`} target="_blank" rel="noreferrer">{p.title}</a>
                          <span className={`small ${p.solved ? "ok" : "dim"}`}>{p.solved ? "✓ solved" : "not yet"}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}

                {detail.profile.cardPlay.themes.length > 0 && (
                  <>
                    <span className="lab" style={{ marginTop: "var(--s4)", display: "block" }}>All weaknesses</span>
                    <ul className="cockpit-themes">
                      {detail.profile.cardPlay.themes.map((t) => (
                        <li key={t.slug}>
                          <div>
                            <strong>{t.label}</strong>
                            <span className={`badge ${t.pillar === "defence" ? "badge-a" : ""}`}>{PILLAR_LABEL[t.pillar]}</span>
                          </div>
                          <p className="small dim">{t.coaching}</p>
                          <p className="small dim">{t.tricksBled} trick{t.tricksBled === 1 ? "" : "s"} · {t.occurrences}× · {t.dealsAffected} deal{t.dealsAffected === 1 ? "" : "s"}</p>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </>
            )}
          </section>
        </div>
      )}
    </>
  );
}
