"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";
import { workspaceHref } from "@/lib/workspace";

// Ported from src/frontend/screens/auth.html. The legacy page rebuilds the
// whole panel's innerHTML per view (renderPasswordMode/renderCodeMode/...);
// here that's a `view` state variable driving which panel renders, same
// idea as ordinary React state instead of DOM string rebuilding.

type View = "picker" | "password" | "code" | "codeVerify" | "forgot1" | "forgot2";

function errorMessage(err: unknown): string {
  if (err instanceof ApiError || err instanceof Error) return err.message;
  return "Something went wrong.";
}

export default function AuthPage() {
  const router = useRouter();
  const { user, isSignedIn, refresh } = useSession();
  const [view, setView] = useState<View>("password");
  const [showPanel, setShowPanel] = useState(false);
  const [identifier, setIdentifier] = useState(""); // shared across code/forgot flows once sent

  // Already signed in (e.g. followed a bookmark back here) — nothing to do.
  useEffect(() => {
    if (user) router.replace(workspaceHref(user));
  }, [user, router]);

  async function afterAuth() {
    const signedInUser = await refresh();
    if (signedInUser) router.replace(workspaceHref(signedInUser));
  }

  if (isSignedIn) return null;

  return (
    <>
      <div className="phead">
        <span className="lab">Welcome to {BRAND_NAME}</span>
        <h1>Continue your Bridge journey</h1>
        <p className="sub">Sign in to access your learning, sessions and conversations, or create an account to get started.</p>
      </div>
      <div className="grid g-side">
        <div className="stack">
          <div className="grid g-2" style={{ maxWidth: 640 }}>
            <button className="pick" onClick={() => setShowPanel(true)}>
              <span className="lab">Returning</span>
              <h3 style={{ marginTop: "var(--s2)" }}>Sign in</h3>
              <p className="small muted" style={{ marginTop: "var(--s2)" }}>
                Continue to your account and personalised dashboard.
              </p>
            </button>
            <Link className="pick" href="/register">
              <span className="lab">New here</span>
              <h3 style={{ marginTop: "var(--s2)" }}>Create an account</h3>
              <p className="small muted" style={{ marginTop: "var(--s2)" }}>
                Choose how you would like to use {BRAND_NAME}.
              </p>
            </Link>
          </div>
          {showPanel && (
            <div style={{ maxWidth: 420 }}>
              <div className="panel">
                <div className="panel-b">
                  {(view === "password" || view === "code") && (
                    <div className="seg" style={{ marginBottom: "var(--s4)" }}>
                      <label>
                        <input
                          type="radio"
                          name="mode"
                          checked={view === "password"}
                          onChange={() => setView("password")}
                        />
                        <span>Password / PIN</span>
                      </label>
                      <label>
                        <input type="radio" name="mode" checked={view === "code"} onChange={() => setView("code")} />
                        <span>One-time code</span>
                      </label>
                    </div>
                  )}
                  {view === "password" && <PasswordMode onSignedIn={afterAuth} onForgot={() => setView("forgot1")} />}
                  {view === "code" && (
                    <CodeMode
                      onCodeSent={(id) => {
                        setIdentifier(id);
                        setView("codeVerify");
                      }}
                    />
                  )}
                  {view === "codeVerify" && <CodeVerify identifier={identifier} onSignedIn={afterAuth} />}
                  {view === "forgot1" && (
                    <ForgotStep1
                      onBack={() => setView("password")}
                      onSent={(id) => {
                        setIdentifier(id);
                        setView("forgot2");
                      }}
                    />
                  )}
                  {view === "forgot2" && <ForgotStep2 identifier={identifier} onSignedIn={afterAuth} />}
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="stack">
          <div className="note">
            <h4>Your progress, in one place</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Keep track of your level, upcoming sessions and the next step in your learning journey.
            </p>
          </div>
          <div className="note note-k">
            <h4>One account, flexible roles</h4>
            <p className="small" style={{ marginTop: "var(--s2)" }}>
              Learn, teach or make yourself available as a playing partner without maintaining separate accounts.
            </p>
          </div>
        </div>
      </div>
    </>
  );
}

function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>
      {message}
    </p>
  );
}

function PasswordMode({ onSignedIn, onForgot }: { onSignedIn: () => void; onForgot: () => void }) {
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await api.login(id.trim(), pw);
      onSignedIn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="field">
        <span className="lab">
          Email, phone, or child username<span className="req">*</span>
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <label className="field">
        <span className="lab">
          Password or PIN<span className="req">*</span>
        </span>
        <input type="password" maxLength={128} value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Sign in &rarr;
      </button>
      <button className="btn btn-q btn-sm" style={{ width: "100%", marginTop: "var(--s2)" }} onClick={onForgot}>
        Forgotten your password or PIN?
      </button>
    </>
  );
}

function CodeMode({ onCodeSent }: { onCodeSent: (identifier: string) => void }) {
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const identifier = id.trim();
    if (!identifier) {
      setError("Enter an email or phone first.");
      return;
    }
    setBusy(true);
    try {
      await api.requestLoginCode(identifier);
      onCodeSent(identifier);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <label className="field">
        <span className="lab">
          Email or phone<span className="req">*</span>
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <p className="small dim" style={{ marginBottom: "var(--s3)" }}>
        We&rsquo;ll send a 6-digit code — child accounts (username + PIN) don&rsquo;t have an email or phone to send
        one to, so they sign in with the PIN instead.
      </p>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Send code &rarr;
      </button>
    </>
  );
}

function CodeVerify({ identifier, onSignedIn }: { identifier: string; onSignedIn: () => void }) {
  const [code, setCode] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await api.verifyLoginCode(identifier, code.trim());
      onSignedIn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginBottom: "var(--s4)" }}>
        <h4>Code sent</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          Check {identifier} — if an account exists for it, a 6-digit code just arrived. Valid for 10 minutes.
        </p>
      </div>
      <label className="field">
        <span className="lab">
          6-digit code<span className="req">*</span>
        </span>
        <input className="mono" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Verify &amp; sign in &rarr;
      </button>
    </>
  );
}

function ForgotStep1({ onBack, onSent }: { onBack: () => void; onSent: (identifier: string) => void }) {
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const identifier = id.trim();
    if (!identifier) {
      setError("Enter an email or phone first.");
      return;
    }
    setBusy(true);
    try {
      await api.forgotPassword(identifier);
      onSent(identifier);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <h3 style={{ marginBottom: "var(--s3)" }}>Reset your password or PIN</h3>
      <label className="field">
        <span className="lab">
          Email or phone<span className="req">*</span>
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Send reset code &rarr;
      </button>
      <button className="btn btn-q btn-sm" style={{ width: "100%", marginTop: "var(--s2)" }} onClick={onBack}>
        &larr; Back to sign in
      </button>
    </>
  );
}

function ForgotStep2({ identifier, onSignedIn }: { identifier: string; onSignedIn: () => void }) {
  const [code, setCode] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setBusy(true);
    try {
      await api.resetPassword(identifier, code.trim(), newPassword);
      await api.login(identifier, newPassword);
      onSignedIn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <div className="note" style={{ borderLeftColor: "var(--good)", background: "var(--good-wash)", marginBottom: "var(--s4)" }}>
        <h4>Code sent</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          Check {identifier} — if an account exists for it, a 6-digit code just arrived. Valid for 15 minutes.
        </p>
      </div>
      <label className="field">
        <span className="lab">
          6-digit code<span className="req">*</span>
        </span>
        <input className="mono" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <label className="field">
        <span className="lab">
          New password or PIN<span className="req">*</span>
        </span>
        <input
          type="password"
          maxLength={128}
          placeholder="At least 8 characters"
          value={newPassword}
          onChange={(e) => setNewPassword(e.target.value)}
        />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Reset &amp; sign in &rarr;
      </button>
    </>
  );
}
