"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { api } from "@/lib/api";
import { useSession } from "@/lib/session";
import { workspaceHref } from "@/lib/workspace";

// One screen, several views: a `view` state variable drives which form shows
// (password, one time code, then the two forgot steps).

type View = "password" | "code" | "codeVerify" | "forgot1" | "forgot2";

function errorMessage(err: unknown): string {
  if (err instanceof ApiError || err instanceof Error) return err.message;
  return "Something went wrong.";
}

const TITLES: Record<View, string> = {
  password: "Log in",
  code: "Log in",
  codeVerify: "Enter the code",
  forgot1: "Reset it",
  forgot2: "New password",
};

export default function AuthPage() {
  const router = useRouter();
  const { user, isSignedIn, refresh } = useSession();
  const [view, setView] = useState<View>("password");
  const [identifier, setIdentifier] = useState(""); // shared across code/forgot flows once sent

  // Already signed in (e.g. followed a bookmark back here): nothing to do.
  useEffect(() => {
    if (user) router.replace(workspaceHref(user));
  }, [user, router]);

  async function afterAuth() {
    const signedInUser = await refresh();
    if (signedInUser) router.replace(workspaceHref(signedInUser));
  }

  if (isSignedIn) return null;

  return (
    <div className="lx-auth">
      <aside className="lx-auth-art" aria-hidden>
        <span className="lx-auth-plate">
          <Image src="/brand/bridgeguru-icon.png" width={240} height={237} alt="" priority />
        </span>
        <span className="lx-auth-welcome">Welcome back</span>
      </aside>
      <section className="lx-auth-form">
        <div className="lx-sheet">
          <h1>{TITLES[view]}</h1>
          {(view === "password" || view === "code") && (
            <div className="lx-tabs" role="tablist" aria-label="How to log in">
              <button type="button" role="tab" aria-selected={view === "password"} onClick={() => setView("password")}>Password</button>
              <button type="button" role="tab" aria-selected={view === "code"} onClick={() => setView("code")}>One time code</button>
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
          <p className="lx-sheet-foot">
            New here? <Link href="/register">Sign up</Link>
          </p>
        </div>
      </section>
    </div>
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
          Email, phone or username
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <label className="field">
        <span className="lab">
          Password or PIN
        </span>
        <input type="password" maxLength={128} value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Log in
      </button>
      <button type="button" className="lx-textbtn" onClick={onForgot}>
        Forgot your password?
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
          Email or phone
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <p className="small dim" style={{ marginBottom: "var(--s3)" }}>
        We send a 6 digit code. Child accounts use their PIN instead.
      </p>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Send code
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
      <p className="lx-sheet-note">If {identifier} has an account, a 6 digit code is on its way. It lasts 10 minutes.</p>
      <label className="field">
        <span className="lab">
          6 digit code
        </span>
        <input className="mono" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Log in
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
      <label className="field">
        <span className="lab">
          Email or phone
        </span>
        <input value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Send reset code
      </button>
      <button type="button" className="lx-textbtn" onClick={onBack}>
        Back to log in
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
      <p className="lx-sheet-note">If {identifier} has an account, a 6 digit code is on its way. It lasts 15 minutes.</p>
      <label className="field">
        <span className="lab">
          6 digit code
        </span>
        <input className="mono" maxLength={6} placeholder="000000" value={code} onChange={(e) => setCode(e.target.value)} />
      </label>
      <label className="field">
        <span className="lab">
          New password or PIN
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
        Save and log in
      </button>
    </>
  );
}
