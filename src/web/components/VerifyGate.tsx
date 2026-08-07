"use client";

// Inline verify-to-continue block for flows where navigating away (e.g. to
// /account, like VerifyNotice does) would lose in-progress form state — the
// instructor/host registration wizards being the main case: step 2 is a
// long profile+schedule form, and submitting it is what actually hits the
// gated /apply endpoint (see assertVerified in lib/server/session.ts). This
// lets the user resend and re-check verification without leaving the page.
import { useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

export function VerifyGate({ action }: { action: string }) {
  const { refresh } = useSession();
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false);

  async function resend() {
    setResendError(null);
    setResendMessage(null);
    setResendBusy(true);
    try {
      const { resent } = await api.resendVerification();
      setResendMessage(resent.length ? `Sent a fresh ${resent.join(" and ")} verification code/link.` : "Nothing to resend.");
    } catch (err) {
      setResendError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setResendBusy(false);
    }
  }

  async function recheck() {
    setRefreshBusy(true);
    try {
      await refresh();
    } finally {
      setRefreshBusy(false);
    }
  }

  return (
    <div className="note" style={{ borderLeftColor: "var(--warn)", background: "var(--warn-wash)", margin: "var(--s3) 0" }}>
      <h4>&#128274; Verify your account to {action}</h4>
      <p className="small" style={{ marginTop: "var(--s2)" }}>
        Check your email or phone for the verification link/code, then come back and tap &ldquo;I&rsquo;ve
        verified&rdquo; below &mdash; your progress on this page won&rsquo;t be lost.
      </p>
      {resendMessage && (
        <p className="small" style={{ color: "var(--good)", marginTop: "var(--s2)" }}>
          {resendMessage}
        </p>
      )}
      {resendError && (
        <p className="small" style={{ color: "var(--warn)", marginTop: "var(--s2)" }}>
          {resendError}
        </p>
      )}
      <div style={{ display: "flex", gap: "var(--s2)", marginTop: "var(--s2)" }}>
        <button type="button" className="btn btn-q btn-sm" disabled={resendBusy} onClick={resend}>
          Resend verification
        </button>
        <button type="button" className="btn btn-p btn-sm" disabled={refreshBusy} onClick={recheck}>
          I&rsquo;ve verified &mdash; check again
        </button>
      </div>
    </div>
  );
}
