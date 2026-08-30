"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type ContentReviewBoard, type ContentReviewItem, type ContentReviewStatus } from "@/lib/api";
import { useSession } from "@/lib/session";

const NEXT: Record<ContentReviewStatus, ContentReviewStatus> = { pending: "reviewed", reviewed: "flagged", flagged: "pending" };
const STATUS_LABEL: Record<ContentReviewStatus, string> = { pending: "pending", reviewed: "✓ reviewed", flagged: "⚑ flagged" };

function Row({ item, onSet }: { item: ContentReviewItem; onSet: (status: ContentReviewStatus, note: string) => void }) {
  const [note, setNote] = useState(item.note ?? "");
  const [editing, setEditing] = useState(false);
  return (
    <li className={`cr-item cr-${item.status}`}>
      <div className="cr-item-main">
        <div>
          <strong>{item.title}</strong>
          <span className="small dim"> · {item.id}</span>
          {item.reviewerName && <span className="small dim"> · {item.reviewerName}</span>}
        </div>
        <button className="btn btn-q btn-sm" onClick={() => onSet(NEXT[item.status], note)}>
          {STATUS_LABEL[item.status]}
        </button>
      </div>
      {editing ? (
        <div className="cr-note-edit">
          <textarea className="field" rows={2} maxLength={600} value={note} onChange={(e) => setNote(e.target.value)} />
          <button className="btn btn-p btn-sm" onClick={() => { onSet(item.status, note); setEditing(false); }}>Save note</button>
        </div>
      ) : (
        <button className="cr-note-toggle small dim" onClick={() => setEditing(true)}>
          {item.note ? `“${item.note}”` : "+ add a note"}
        </button>
      )}
    </li>
  );
}

export default function ContentReviewPage() {
  const router = useRouter();
  const { hasRole, loading } = useSession();
  const [board, setBoard] = useState<ContentReviewBoard | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => api.contentReviewBoard().then(setBoard, setError), []);
  useEffect(() => { if (!loading && !hasRole("admin")) router.replace("/auth"); }, [hasRole, loading, router]);
  useEffect(() => { if (hasRole("admin")) void load(); }, [hasRole, load]);

  const set = useCallback((item: ContentReviewItem, status: ContentReviewStatus, note: string) => {
    api.setContentReview({ itemKind: item.kind, itemId: item.id, status, note: note.trim() || undefined }).then(setBoard, setError);
  }, []);

  if (!hasRole("admin")) return null;
  if (error && !board) return <ErrorPanel error={error} />;
  if (!board) return <p className="small dim">Loading the content checklist…</p>;

  const { summary } = board;
  return (
    <>
      <div className="phead">
        <span className="lab">Content review</span>
        <h1>Launch sign-off checklist</h1>
        <p className="sub">
          Every reviewable content item — foundations, the mistake taxonomy, the deal skeletons, the defence
          corpus, the bidding bank. Two trusted players walk this list before the pilot. Card-play correctness
          is the launch gate (<code>release-audit.md</code>).
        </p>
      </div>

      <section className={`panel panel-b cr-summary${summary.launchReady ? " is-ready" : ""}`}>
        <div className="cr-summary-num"><b>{summary.reviewed}</b><span>of {summary.total} reviewed</span></div>
        {summary.flagged > 0 && <div className="cr-summary-num cr-flagged"><b>{summary.flagged}</b><span>flagged</span></div>}
        <p className="small">
          {summary.launchReady
            ? "✓ Every launch-critical item is reviewed and nothing is flagged — the content gate is clear."
            : `${summary.launchCriticalRemaining} launch-critical item${summary.launchCriticalRemaining === 1 ? "" : "s"} still to review${summary.flagged ? `, ${summary.flagged} flagged` : ""}.`}
        </p>
      </section>

      {board.groups.map((g) => (
        <section key={g.kind} className="panel panel-b">
          <div className="cr-group-head">
            <span className="lab">{g.label}{g.launchCritical && <span className="badge badge-a">launch gate</span>}</span>
            <span className="small dim">{g.reviewed}/{g.total} reviewed{g.flagged ? ` · ${g.flagged} flagged` : ""}</span>
          </div>
          <ul className="cr-items">
            {g.items.map((item) => (
              <Row key={`${item.kind}:${item.id}`} item={item} onSet={(status, note) => set(item, status, note)} />
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
