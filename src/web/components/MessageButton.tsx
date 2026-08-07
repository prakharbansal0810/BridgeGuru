"use client";

import Link from "next/link";
import { useState } from "react";
import { api } from "@/lib/api";

// A small inline compose box on a public instructor/host profile page —
// the mechanism for a learner/seeker and an offline instructor/host to
// exchange messages and agree on a meeting location before (or instead of)
// booking a fixed weekly slot. Anyone signed in can message anyone else,
// no prior booking required (see lib/server/messaging/service.ts's
// sendMessage doc comment) — this is deliberately reachable regardless of
// whether the BookingPanel next to it is even shown.
export function MessageButton({ recipientId, recipientName }: { recipientId: string; recipientName: string }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function send() {
    setError(null);
    if (!body.trim()) {
      setError("Write a message first.");
      return;
    }
    setBusy(true);
    try {
      await api.sendMessage(recipientId, body.trim());
      setSent(true);
      setBody("");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="panel">
      <div className="panel-b">
        <span className="lab">Message {recipientName}</span>
        {sent ? (
          <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginTop: "var(--s2)" }}>
            <h4>Sent</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              <Link href={`/messages/${encodeURIComponent(recipientId)}`}>View the conversation</Link> or send
              another below.
            </p>
          </div>
        ) : (
          <p className="small dim" style={{ margin: "var(--s2) 0" }}>
            Agree on a meeting location for an in-person class or match before you book, or ask a question first.
          </p>
        )}
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          placeholder={`Hi ${recipientName}, ...`}
          style={{ marginTop: sent ? "var(--s3)" : 0 }}
        />
        {error && (
          <p className="small" style={{ color: "var(--warn)", margin: "var(--s2) 0" }}>
            {error}
          </p>
        )}
        <button className="btn btn-q" style={{ width: "100%", marginTop: "var(--s2)" }} disabled={busy} onClick={send}>
          Send message &rarr;
        </button>
      </div>
    </div>
  );
}
