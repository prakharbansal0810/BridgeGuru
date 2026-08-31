"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type AssignedPuzzle, type MyPuzzle, type PublicPuzzle } from "@/lib/api";
import { useSession } from "@/lib/session";

function ShareBlock({ slug }: { slug: string }) {
  const [copied, setCopied] = useState<string | null>(null);
  const origin = typeof window !== "undefined" ? window.location.origin : "";
  const link = `${origin}/puzzle/${slug}`;
  const embed = `<iframe src="${origin}/embed/puzzle/${slug}" width="360" height="440" style="border:1px solid #ccc;border-radius:8px" title="Bridge puzzle"></iframe>`;
  const copy = (text: string, which: string) => {
    void navigator.clipboard?.writeText(text).then(() => {
      setCopied(which);
      window.setTimeout(() => setCopied(null), 1500);
    });
  };
  return (
    <div className="puzcreate-share">
      <label className="lab">Share link</label>
      <div className="puzcreate-copyrow">
        <input className="field" readOnly value={link} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn btn-q btn-sm" onClick={() => copy(link, "link")}>{copied === "link" ? "Copied" : "Copy"}</button>
      </div>
      <label className="lab">Embed</label>
      <div className="puzcreate-copyrow">
        <textarea className="field" readOnly rows={2} value={embed} onFocus={(e) => e.currentTarget.select()} />
        <button className="btn btn-q btn-sm" onClick={() => copy(embed, "embed")}>{copied === "embed" ? "Copied" : "Copy"}</button>
      </div>
    </div>
  );
}

export default function PuzzlesPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [list, setList] = useState<MyPuzzle[] | null>(null);
  const [assigned, setAssigned] = useState<AssignedPuzzle[]>([]);
  const [fresh, setFresh] = useState<PublicPuzzle | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => api.myPuzzles().then((r) => { setList(r.puzzles); setAssigned(r.assigned); }, setError), []);
  const allowed = hasRole("learner") || hasRole("instructor");
  useEffect(() => { if (!loading && !allowed) router.replace("/auth"); }, [allowed, loading, router]);
  useEffect(() => { if (allowed) void load(); }, [allowed, load]);

  const generate = useCallback((mode: "declarer" | "defence") => {
    setBusy(true);
    setError(null);
    api.generatePuzzle(mode).then((r) => { setFresh(r.puzzle); void load(); }, setError).finally(() => setBusy(false));
  }, [load]);

  if (!(hasRole("learner") || hasRole("instructor"))) return null;

  return (
    <>
      <div className="phead">
        <span className="lab">Puzzle maker</span>
        <h1>Turn a deal into a shareable puzzle</h1>
        <p className="sub">
          One decision, one link. Send it to a partner or a student, or drop the embed into a page — anyone can
          try it without an account, and you see how many got it. To build one from a deal you&rsquo;ve just
          analysed, use <strong>Make a puzzle from this deal</strong> on the analysis.
        </p>
      </div>

      {error != null && <ErrorPanel error={error} />}

      {assigned.length > 0 && (
        <section className="panel panel-b">
          <span className="lab">Assigned to you</span>
          <p className="small dim">Puzzles an instructor picked for you. Solve them signed in and they&rsquo;ll see it land.</p>
          <ul className="puzcreate-list">
            {assigned.map((p) => (
              <li key={p.slug}>
                <div>
                  <a href={`/puzzle/${p.slug}`}>{p.title}</a>
                  <span className="small dim"> · {p.contract} · from {p.assignedBy}</span>
                </div>
                <span className={`small ${p.solved ? "ok" : "dim"}`}>{p.solved ? "✓ solved" : "not yet"}</span>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="panel panel-b">
        <span className="lab">New puzzle</span>
        <p className="small dim">Generate a fresh, difficulty-rated position to share.</p>
        <div className="btn-row">
          <button className="btn btn-p" disabled={busy} onClick={() => generate("declarer")}>{busy ? "Building…" : "Declarer puzzle"}</button>
          <button className="btn btn-q" disabled={busy} onClick={() => generate("defence")}>Defence puzzle</button>
        </div>
        {fresh && (
          <div className="puzcreate-fresh">
            <p><strong>{fresh.title}</strong> — {fresh.contract}. Ready to share.</p>
            <ShareBlock slug={fresh.slug} />
          </div>
        )}
      </section>

      <section className="panel panel-b">
        <span className="lab">Your puzzles</span>
        {!list ? (
          <p className="small dim">Loading…</p>
        ) : list.length === 0 ? (
          <p className="small dim">None yet.</p>
        ) : (
          <ul className="puzcreate-list">
            {list.map((p) => (
              <li key={p.slug}>
                <div>
                  <a href={`/puzzle/${p.slug}`} target="_blank" rel="noreferrer">{p.title}</a>
                  <span className="small dim"> · {p.contract} · {p.source}</span>
                </div>
                <span className="small dim">{p.solvedCount}/{p.solveCount} solved</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
  );
}
