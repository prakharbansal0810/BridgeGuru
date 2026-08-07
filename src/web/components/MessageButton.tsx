"use client";

import Link from "next/link";
import { useState } from "react";
import { MessageComposer } from "@/components/MessageComposer";
import { ProposeMeetingButton } from "@/components/ProposeMeetingButton";

// A small inline compose box on a public instructor/host profile page —
// the mechanism for a learner/seeker and an offline instructor/host to
// exchange messages and agree on a meeting location before (or instead of)
// booking a fixed weekly slot. Anyone signed in can message anyone else,
// no prior booking required (see lib/server/messaging/service.ts's
// sendMessage doc comment) — this is deliberately reachable regardless of
// whether the BookingPanel next to it is even shown.
//
// Free text here goes through the server-side content filter (contact
// info / off-platform routing / profanity — see contentFilter.ts); for
// actually agreeing on a real address, ProposeMeetingButton next to this
// is the structured, filter-free path (see that component's doc comment).
export function MessageButton({
  recipientId,
  recipientName,
  meetingLocations = [],
}: {
  recipientId: string;
  recipientName: string;
  /** The recipient's own declared in-person locations — [] hides "Propose a meeting" entirely. */
  meetingLocations?: string[];
}) {
  const [sent, setSent] = useState(false);

  return (
    <div className="panel">
      <div className="panel-b">
        <span className="lab">Message {recipientName}</span>
        {sent ? (
          <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginTop: "var(--s2)", marginBottom: "var(--s3)" }}>
            <h4>Sent</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              <Link href={`/messages/${encodeURIComponent(recipientId)}`}>View the conversation</Link> or send
              another below.
            </p>
          </div>
        ) : (
          <p className="small dim" style={{ margin: "var(--s2) 0" }}>
            Ask a question before you book.
            {meetingLocations.length > 0 &&
              " To agree on a meeting location, use “Propose a meeting” below instead of typing an address."}
          </p>
        )}
        <MessageComposer recipientId={recipientId} placeholder={`Hi ${recipientName}, ...`} onSent={() => setSent(true)} />
        <ProposeMeetingButton recipientId={recipientId} locations={meetingLocations} onSent={() => setSent(true)} />
      </div>
    </div>
  );
}
