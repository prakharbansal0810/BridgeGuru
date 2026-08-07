"use client";

import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type DirectMessage } from "@/lib/api";
import { useSession } from "@/lib/session";

// One conversation thread — full history with one counterpart, oldest
// first, plus a compose box. Viewing this page is what marks the
// counterpart's messages read (see getThread's own doc comment on the
// server side).
export default function MessageThreadPage() {
  const router = useRouter();
  const params = useParams<{ userId: string }>();
  const counterpartId = decodeURIComponent(params.userId);
  const { isSignedIn, user, loading: sessionLoading } = useSession();
  const [counterpartName, setCounterpartName] = useState<string | null>(null);
  const [messages, setMessages] = useState<DirectMessage[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [sendError, setSendError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.getThread(counterpartId).then((r) => {
      setCounterpartName(r.counterpartName);
      setMessages(r.messages);
    }, setError);
  }, [counterpartId]);

  useEffect(() => {
    if (!sessionLoading && !isSignedIn) router.replace("/auth");
  }, [sessionLoading, isSignedIn, router]);

  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  async function send() {
    setSendError(null);
    if (!body.trim()) return;
    setBusy(true);
    try {
      await api.sendMessage(counterpartId, body.trim());
      setBody("");
      load();
    } catch (err) {
      setSendError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Messages</span>
        <h1>{counterpartName ?? "Conversation"}</h1>
      </div>
      <div className="panel">
        <div className="panel-b">
          {messages === null ? (
            <p className="small dim">Loading&hellip;</p>
          ) : messages.length === 0 ? (
            <p className="small dim">No messages yet — say hello below.</p>
          ) : (
            <div className="stack-s" style={{ marginBottom: "var(--s3)", display: "flex", flexDirection: "column" }}>
              {messages.map((m) => {
                const mine = m.senderId === user?.id;
                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: mine ? "flex-end" : "flex-start",
                      maxWidth: "70%",
                      background: mine ? "var(--accent-wash)" : "var(--surface-2)",
                      border: "1px solid var(--rule)",
                      borderRadius: 6,
                      padding: "8px 10px",
                    }}
                  >
                    <p className="small" style={{ margin: 0, whiteSpace: "pre-wrap" }}>
                      {m.body}
                    </p>
                  </div>
                );
              })}
            </div>
          )}
          {sendError && (
            <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s2)" }}>
              {sendError}
            </p>
          )}
          <textarea rows={2} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Write a message..." />
          <button className="btn btn-p" style={{ marginTop: "var(--s2)" }} disabled={busy} onClick={send}>
            Send &rarr;
          </button>
        </div>
      </div>
    </>
  );
}
