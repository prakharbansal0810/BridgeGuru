"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type MessageThread } from "@/lib/api";
import { hue } from "@/lib/format";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";

const POLL_MS = 20_000;

// Inbox: every thread this user has, most recently active first. Poll-on-
// page-visit, not real-time — see lib/server/messaging/service.ts's header
// comment for why. Reached from the "Messages" nav link or a "View the
// conversation" link after sending a first message from a profile page.
export default function MessagesPage() {
  const router = useRouter();
  const { isSignedIn, loading: sessionLoading } = useSession();
  const [threads, setThreads] = useState<MessageThread[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const load = useCallback(() => {
    api.listThreads().then(setThreads, setError);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isSignedIn) router.replace("/auth");
  }, [sessionLoading, isSignedIn, router]);

  useEffect(() => {
    if (isSignedIn) load();
  }, [isSignedIn, load]);

  usePollWhileFocused(isSignedIn ? load : () => {}, POLL_MS);

  if (!isSignedIn) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Messages</span>
        <h1>Inbox</h1>
      </div>
      {threads === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : threads.length === 0 ? (
        <div className="note">
          <h4>No messages yet</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Message an instructor or host from their profile page to start a conversation — e.g. to agree on a
            location for an in-person class or match.
          </p>
        </div>
      ) : (
        threads.map((t) => {
          const h = hue(t.counterpartName);
          return (
            <Link
              className="pcard"
              href={`/messages/${encodeURIComponent(t.counterpartId)}`}
              key={t.counterpartId}
              style={{ display: "flex", alignItems: "center", gap: "var(--s3)", marginBottom: "var(--s3)" }}
            >
              <div className="avatar" style={{ background: `hsl(${h},58%,88%)`, color: `hsl(${h},60%,28%)`, flex: "0 0 auto" }}>
                {(t.counterpartName || "?").slice(0, 2).toUpperCase()}
              </div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div className="row" style={{ justifyContent: "space-between" }}>
                  <b>{t.counterpartName}</b>
                  {t.unreadCount > 0 && <span className="badge badge-a">{t.unreadCount}</span>}
                </div>
                <p className="small dim" style={{ marginTop: 2, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                  {t.lastMessageMine ? "You: " : ""}
                  {t.lastMessage}
                </p>
              </div>
            </Link>
          );
        })
      )}
    </>
  );
}
