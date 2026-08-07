"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";

// A minimal account-management surface — previously the only way to act on
// your own account was signup/login/logout; nothing self-service existed
// for verification status or deletion. Not a full settings page (no
// password change, no profile edit — those already live on
// instructor-profile/host-profile for the roles that have one); just the
// two things task #24 asked for that had nowhere to live yet.
export default function AccountPage() {
  const router = useRouter();
  const { user, isSignedIn, loading, refresh } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  if (loading) return <p className="small dim">Loading&hellip;</p>;
  if (!isSignedIn || !user) return null;

  async function resendVerification() {
    setResendError(null);
    setResendMessage(null);
    setResendBusy(true);
    try {
      const { resent } = await api.resendVerification();
      setResendMessage(
        resent.length ? `Sent a fresh ${resent.join(" and ")} verification code/link.` : "Nothing to resend."
      );
    } catch (err) {
      setResendError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setResendBusy(false);
    }
  }

  async function deleteAccount() {
    setError(null);
    setBusy(true);
    try {
      await api.deleteAccount();
      await refresh();
      router.push("/");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
      setBusy(false);
    }
  }

  return (
    <>
      <div className="phead">
        <span className="lab">Account</span>
        <h1>My account</h1>
      </div>
      <div className="grid g-side">
        <div className="panel">
          <div className="panel-b" style={{ maxWidth: 560 }}>
            <div className="grid g-2" style={{ marginBottom: "var(--s3)" }}>
              <label className="field">
                <span className="lab">Name</span>
                <input value={user.displayName} disabled />
              </label>
              <label className="field">
                <span className="lab">Roles</span>
                <input value={user.roles.join(", ")} disabled />
              </label>
            </div>
            {user.email && (
              <label className="field">
                <span className="lab">Email {user.emailVerified ? "(verified)" : "(not yet verified)"}</span>
                <input value={user.email} disabled />
              </label>
            )}
            {user.phone && (
              <label className="field">
                <span className="lab">Phone {user.phoneVerified ? "(verified)" : "(not yet verified)"}</span>
                <input value={user.phone} disabled />
              </label>
            )}
            {((user.email && !user.emailVerified) || (user.phone && !user.phoneVerified)) && (
              <div className="note" style={{ borderLeftColor: "var(--warn)", margin: "var(--s3) 0" }}>
                <h4>Verify your {user.email && !user.emailVerified ? "email" : "phone"}</h4>
                <p className="small" style={{ marginTop: "var(--s2)" }}>
                  Check what you were sent at signup for the verification link/code. It doesn&rsquo;t block anything
                  yet, but it will be required for some actions in future.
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
                <button
                  className="btn btn-q btn-sm"
                  style={{ marginTop: "var(--s2)" }}
                  disabled={resendBusy}
                  onClick={resendVerification}
                >
                  Resend verification
                </button>
              </div>
            )}

            <div
              className="note"
              style={{ borderLeftColor: "var(--warn)", marginTop: "var(--s5)" }}
            >
              <h4>Danger zone</h4>
              <p className="small" style={{ marginTop: "var(--s2)" }}>
                Deleting your account is permanent — your profile, bookings, and payment history are removed. If
                you&rsquo;re a guardian, you&rsquo;ll need to remove or reassign your children&rsquo;s accounts
                first.
              </p>
              {error && (
                <p className="small" style={{ color: "var(--warn)", marginTop: "var(--s2)" }}>
                  {error}
                </p>
              )}
              {!confirming ? (
                <button
                  className="btn btn-q btn-sm"
                  style={{ marginTop: "var(--s3)" }}
                  onClick={() => setConfirming(true)}
                >
                  Delete my account
                </button>
              ) : (
                <div className="row" style={{ marginTop: "var(--s3)", gap: "var(--s2)" }}>
                  <button className="btn btn-p btn-sm" disabled={busy} onClick={deleteAccount}>
                    Yes, permanently delete it
                  </button>
                  <button className="btn btn-q btn-sm" disabled={busy} onClick={() => setConfirming(false)}>
                    Cancel
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
        <div className="note">
          <h4>Changed your mind?</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            There&rsquo;s no undo once deleted — sign up again with the same email/phone later if you want back in.
          </p>
        </div>
      </div>
    </>
  );
}
