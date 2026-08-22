"use client";

import { useState } from "react";
import { api, ApiError, type DirectMessage } from "@/lib/api";
import { VerifyNotice } from "@/components/VerifyNotice";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

interface ContentViolation {
  violations: string[];
  suggested: string;
}

function isContentViolation(err: unknown): ContentViolation | null {
  if (!(err instanceof ApiError) || err.status !== 422) return null;
  const body = err.body as { violations?: unknown; suggested?: unknown } | null;
  if (!body || !Array.isArray(body.violations) || typeof body.suggested !== "string") return null;
  return { violations: body.violations as string[], suggested: body.suggested };
}

/**
 * Shared compose box for MessageButton (profile pages) and the thread page.
 * The one non-obvious behavior: when sendMessage 422s with a content-filter
 * violation (see lib/server/messaging/contentFilter.ts), nothing has been
 * sent yet — this shows the reason plus the server's redacted suggestion
 * and waits for an explicit "Send this instead" or "Edit it myself" before
 * anything actually goes out. Nobody's words get silently rewritten and
 * sent without them seeing it first.
 */
export function MessageComposer({
  recipientId,
  placeholder,
  onSent,
  buttonLabel = "Send →",
}: {
  recipientId: string;
  placeholder?: string;
  onSent?: (message: DirectMessage) => void;
  buttonLabel?: string;
}) {
  const { isVerified } = useSession();
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [violation, setViolation] = useState<ContentViolation | null>(null);

  async function attemptSend(text: string) {
    setError(null);
    setBusy(true);
    try {
      const message = await api.sendMessage(recipientId, text);
      setBody("");
      setViolation(null);
      onSent?.(message);
    } catch (err) {
      const cv = isContentViolation(err);
      if (cv) {
        setViolation(cv);
      } else {
        setError(err instanceof Error ? err.message : "Something went wrong.");
      }
    } finally {
      setBusy(false);
    }
  }

  function send() {
    if (!body.trim()) return;
    attemptSend(body.trim());
  }

  function sendSuggested() {
    if (!violation) return;
    attemptSend(violation.suggested);
  }

  function editInstead() {
    if (!violation) return;
    setBody(violation.suggested);
    setViolation(null);
  }

  return (
    <div>
      {!isVerified && <VerifyNotice action="send messages" />}
      {violation && (
        <div
          className="note"
          style={{ borderLeftColor: "var(--warn)", background: "var(--warn-wash)", marginBottom: "var(--s3)" }}
        >
          <h4>Can&rsquo;t send that as written</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Sharing {violation.violations.join(" or ")} isn&rsquo;t allowed here — keep the conversation on {BRAND_NAME} so
            it stays covered by verification and reporting. Here&rsquo;s your message with that part removed:
          </p>
          <p
            className="small"
            style={{
              marginTop: "var(--s2)",
              padding: "8px 10px",
              background: "var(--surface)",
              border: "1px solid var(--rule)",
              borderRadius: 4,
              whiteSpace: "pre-wrap",
            }}
          >
            {violation.suggested}
          </p>
          <div className="row" style={{ gap: "var(--s2)", marginTop: "var(--s2)" }}>
            <button className="btn btn-p btn-sm" disabled={busy} onClick={sendSuggested}>
              Send this instead
            </button>
            <button className="btn btn-q btn-sm" disabled={busy} onClick={editInstead}>
              Edit it myself
            </button>
          </div>
        </div>
      )}
      {error && (
        <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s2)" }}>
          {error}
        </p>
      )}
      <textarea rows={3} value={body} onChange={(e) => setBody(e.target.value)} placeholder={placeholder ?? "Write a message..."} />
      <button
        className="btn btn-p"
        style={{ marginTop: "var(--s2)" }}
        disabled={busy || !body.trim() || !isVerified}
        onClick={send}
      >
        {buttonLabel}
      </button>
    </div>
  );
}
