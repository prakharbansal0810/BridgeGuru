"use client";

import { useState } from "react";
import { api } from "@/lib/api";

/** A small "Report this conversation" affordance — the human backstop for
 * whatever the message content filter can't catch (see
 * lib/server/messaging/contentFilter.ts's module comment). Reports the
 * person, not one specific message — an admin reviews the reporter's own
 * account of what happened from /admin/reports. */
export function ReportButton({ reportedId }: { reportedId: string }) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (sent) {
    return <p className="small dim">Reported — an admin will review this.</p>;
  }

  if (!open) {
    return (
      <button className="btn btn-q btn-sm" onClick={() => setOpen(true)}>
        Report this conversation
      </button>
    );
  }

  async function send() {
    setError(null);
    if (!reason.trim()) {
      setError("Say what happened.");
      return;
    }
    setBusy(true);
    try {
      await api.reportUser(reportedId, reason.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel" style={{ marginTop: "var(--s2)" }}>
      <div className="panel-b">
        <span className="lab">Report this conversation</span>
        <p className="small dim" style={{ margin: "var(--s2) 0" }}>
          Tell us what happened — an admin will review it.
        </p>
        <textarea rows={2} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="What happened?" />
        {error && (
          <p className="small" style={{ color: "var(--warn)", margin: "var(--s2) 0" }}>
            {error}
          </p>
        )}
        <div className="row" style={{ gap: "var(--s2)", marginTop: "var(--s2)" }}>
          <button className="btn btn-p btn-sm" disabled={busy} onClick={send}>
            Submit report
          </button>
          <button className="btn btn-q btn-sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
