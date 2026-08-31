"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { CardViewToggle } from "../learner-quiz/_shared";

// Self-service profile edit + verification status + account deactivation
// (a soft delete — see deactivateUser's own doc comment for why this
// isn't a real prisma.user.delete). Name changes freely; email/phone
// changes re-open verification on that channel (see updateProfile's own
// doc comment for why) rather than silently accepting an unproven new
// address/number.
export default function AccountPage() {
  const router = useRouter();
  const { user, isSignedIn, isChild, loading, refresh } = useSession();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendBusy, setResendBusy] = useState(false);
  const [resendMessage, setResendMessage] = useState<string | null>(null);
  const [resendError, setResendError] = useState<string | null>(null);

  // Profile fields — `user` isn't loaded yet on first render (session
  // bootstrap is async), so these can't just be `useState(user?.x ?? "")`;
  // that initializer only ever runs once, on mount, and would leave the
  // fields permanently empty. Synced from `user` once it (and any later
  // change to it, e.g. after saveProfile's refresh()) actually arrives.
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileMessage, setProfileMessage] = useState<string | null>(null);
  const [profileError, setProfileError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setName(user.displayName);
    setEmail(user.email ?? "");
    setPhone(user.phone ?? "");
  }, [user]);

  // Password change
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordMessage, setPasswordMessage] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);

  if (loading) return <p className="small dim">Loading&hellip;</p>;
  if (!isSignedIn || !user) return null;

  const nameChanged = name.trim() !== user.displayName;
  const emailChanged = email.trim() !== (user.email ?? "");
  const phoneChanged = phone.trim() !== (user.phone ?? "");
  const profileDirty = nameChanged || emailChanged || phoneChanged;

  async function saveProfile() {
    setProfileError(null);
    setProfileMessage(null);
    if (!name.trim()) {
      setProfileError("Name can't be empty.");
      return;
    }
    setProfileBusy(true);
    try {
      const input: { displayName?: string; email?: string; phone?: string } = {};
      if (nameChanged) input.displayName = name.trim();
      if (emailChanged && email.trim()) input.email = email.trim();
      if (phoneChanged && phone.trim()) input.phone = phone.trim();
      await api.updateProfile(input);
      await refresh();
      setProfileMessage(
        emailChanged || phoneChanged
          ? "Saved. Check the new email/phone for a fresh verification link/code."
          : "Saved."
      );
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setProfileBusy(false);
    }
  }

  async function changePassword() {
    setPasswordError(null);
    setPasswordMessage(null);
    if (!currentPassword || !newPassword) {
      setPasswordError("Fill in both fields.");
      return;
    }
    setPasswordBusy(true);
    try {
      await api.changePassword(currentPassword, newPassword);
      setCurrentPassword("");
      setNewPassword("");
      setPasswordMessage("Password changed.");
    } catch (err) {
      setPasswordError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setPasswordBusy(false);
    }
  }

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

  async function deactivateAccount() {
    setError(null);
    setBusy(true);
    try {
      await api.deactivateAccount();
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
            <span className="lab" style={{ display: "block", marginBottom: "var(--s3)" }}>
              Profile
            </span>
            <div className="grid g-2" style={{ marginBottom: "var(--s3)" }}>
              <label className="field">
                <span className="lab">Name</span>
                <input value={name} onChange={(e) => setName(e.target.value)} />
              </label>
              <label className="field">
                <span className="lab">Roles</span>
                <input value={user.roles.join(", ")} disabled />
              </label>
            </div>
            {!isChild && (
              <>
                <label className="field">
                  <span className="lab">Email {user.email ? (user.emailVerified ? "(verified)" : "(not yet verified)") : ""}</span>
                  <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="you@example.com" />
                </label>
                <label className="field">
                  <span className="lab">Phone {user.phone ? (user.phoneVerified ? "(verified)" : "(not yet verified)") : ""}</span>
                  <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="+919876543210" />
                </label>
              </>
            )}
            {emailChanged && (
              <p className="small dim" style={{ marginTop: "var(--s1)" }}>
                Changing your email will require verifying the new one before it shows as verified again.
              </p>
            )}
            {phoneChanged && (
              <p className="small dim" style={{ marginTop: "var(--s1)" }}>
                Changing your phone will require verifying the new one before it shows as verified again.
              </p>
            )}
            {profileError && (
              <p className="small" style={{ color: "var(--warn)", marginTop: "var(--s2)" }}>
                {profileError}
              </p>
            )}
            {profileMessage && (
              <p className="small" style={{ color: "var(--good)", marginTop: "var(--s2)" }}>
                {profileMessage}
              </p>
            )}
            <button
              className="btn btn-p btn-sm"
              style={{ marginTop: "var(--s3)" }}
              disabled={profileBusy || !profileDirty}
              onClick={saveProfile}
            >
              Save profile
            </button>

            {((user.email && !user.emailVerified) || (user.phone && !user.phoneVerified)) && (
              <div className="note" style={{ borderLeftColor: "var(--warn)", margin: "var(--s4) 0" }}>
                <h4>Verify your {user.email && !user.emailVerified ? "email" : "phone"}</h4>
                <p className="small" style={{ marginTop: "var(--s2)" }}>
                  Check what you were sent for the verification link/code. This is required before you can apply as
                  an instructor/host, book a class or session, or send messages.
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

            <div style={{ borderTop: "1px solid var(--rule)", margin: "var(--s5) 0 var(--s4)" }} />
            <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>Card display</span>
            <p className="small muted" style={{ marginTop: 0 }}>
              How your hand is laid out on every deal board. <b>Fanned</b> shows every card in full;
              <b> Stacked</b> overlaps them so a whole hand fits on a small screen — hover or tap a card to lift it.
              You can also switch this from the board itself.
            </p>
            <div style={{ marginTop: "var(--s2)" }}><CardViewToggle /></div>

            {!isChild && (
              <>
                <div style={{ borderTop: "1px solid var(--rule)", margin: "var(--s5) 0 var(--s4)" }} />
                <span className="lab" style={{ display: "block", marginBottom: "var(--s3)" }}>
                  Change password
                </span>
                <div className="grid g-2">
                  <label className="field">
                    <span className="lab">Current password</span>
                    <input
                      type="password"
                      value={currentPassword}
                      onChange={(e) => setCurrentPassword(e.target.value)}
                    />
                  </label>
                  <label className="field">
                    <span className="lab">New password</span>
                    <input type="password" value={newPassword} onChange={(e) => setNewPassword(e.target.value)} />
                  </label>
                </div>
                {passwordError && (
                  <p className="small" style={{ color: "var(--warn)", marginTop: "var(--s2)" }}>
                    {passwordError}
                  </p>
                )}
                {passwordMessage && (
                  <p className="small" style={{ color: "var(--good)", marginTop: "var(--s2)" }}>
                    {passwordMessage}
                  </p>
                )}
                <button
                  className="btn btn-p btn-sm"
                  style={{ marginTop: "var(--s3)" }}
                  disabled={passwordBusy}
                  onClick={changePassword}
                >
                  Change password
                </button>
              </>
            )}

            <div className="note" style={{ borderLeftColor: "var(--warn)", marginTop: "var(--s5)" }}>
              <h4>Deactivate account</h4>
              <p className="small" style={{ marginTop: "var(--s2)" }}>
                This signs you out everywhere and blocks future logins — your profile, bookings, and payment history
                stay in place, they&rsquo;re just no longer accessible. If you&rsquo;re a guardian, you&rsquo;ll need
                to remove or reassign your children&rsquo;s accounts first.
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
                  Deactivate my account
                </button>
              ) : (
                <div className="row" style={{ marginTop: "var(--s3)", gap: "var(--s2)" }}>
                  <button className="btn btn-p btn-sm" disabled={busy} onClick={deactivateAccount}>
                    Yes, deactivate it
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
            There&rsquo;s no self-service way back in — a deactivated account can only be reactivated by an admin,
            not by signing up again or logging back in.
          </p>
        </div>
      </div>
    </>
  );
}
