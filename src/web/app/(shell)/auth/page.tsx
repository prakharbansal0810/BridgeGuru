"use client";

import Image from "next/image";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { ApiError } from "@/lib/api";
import { api } from "@/lib/api";
import type { CodeDelivery, PublicUser } from "@/lib/api/types";
import { useSession } from "@/lib/session";
import { workspaceHref } from "@/lib/workspace";

// The log in screen. One screen, several views: a `view` state variable drives
// which form shows (password, one time code, then the two forgot steps). Above
// the forms the person says whether they are here as a student or an
// instructor; that decides where they land after logging in and which sign up
// link is offered. `/auth?as=instructor` opens with Instructor already picked.

type View = "password" | "code" | "codeVerify" | "forgot1" | "forgot2";

/** Who is logging in: a student (learner) or an instructor. */
type LoginAs = "student" | "instructor";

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

/** The page itself: wraps the screen so it can read `?as=instructor` from the address. */
export default function AuthPage() {
  return (
    <Suspense>
      <AuthScreen />
    </Suspense>
  );
}

function AuthScreen() {
  const router = useRouter();
  // Opened from an "instructor" link (/auth?as=instructor): start with Instructor picked.
  const startAs: LoginAs = useSearchParams().get("as") === "instructor" ? "instructor" : "student";
  const { user, isSignedIn, refresh } = useSession();
  const [view, setView] = useState<View>("password");
  const [identifier, setIdentifier] = useState(""); // shared across code/forgot flows once sent
  const [delivery, setDelivery] = useState<CodeDelivery | null>(null); // where the last code went
  const [loginAs, setLoginAs] = useState<LoginAs>(startAs);

  // Already signed in (e.g. followed a bookmark back here): nothing to do.
  useEffect(() => {
    if (user) router.replace(workspaceHref(user));
  }, [user, router]);

  /**
   * After a successful log in, go to the side of the app the person picked —
   * the instructor dashboard or the student home — when their account has
   * that role; otherwise to their own usual first screen.
   */
  async function afterAuth() {
    const signedInUser = await refresh();
    if (signedInUser) router.replace(landingFor(signedInUser, loginAs));
  }

  // Sign up page matching the side picked: the instructor application or the general one.
  const signUpHref = loginAs === "instructor" ? "/register/instructor" : "/register";

  /** Remembers where a code went and moves to the matching "enter the code" step. */
  function codeSent(next: View) {
    return (id: string, sent: CodeDelivery) => {
      setIdentifier(id);
      setDelivery(sent);
      setView(next);
    };
  }

  if (isSignedIn) return null;

  return (
    <div className="lx-auth">
      <aside className="lx-auth-art" aria-hidden>
        <span className="lx-auth-plate">
          <Image src="/brand/bridgeguru-icon.png" width={240} height={237} alt="" priority />
        </span>
        <span className="lx-auth-welcome">{loginAs === "instructor" ? "Welcome back, coach" : "Welcome back"}</span>
      </aside>
      <section className="lx-auth-form">
        <div className="lx-sheet">
          <h1>{TITLES[view]}</h1>
          {(view === "password" || view === "code") && <LoginAsPicker value={loginAs} onChange={setLoginAs} />}
          {(view === "password" || view === "code") && (
            <div className="lx-tabs" role="tablist" aria-label="How to log in">
              <button type="button" role="tab" aria-selected={view === "password"} onClick={() => setView("password")}>Password</button>
              <button type="button" role="tab" aria-selected={view === "code"} onClick={() => setView("code")}>One time code</button>
            </div>
          )}
          {view === "password" && <PasswordMode onSignedIn={afterAuth} onForgot={() => setView("forgot1")} signUpHref={signUpHref} />}
          {view === "code" && <CodeMode onCodeSent={codeSent("codeVerify")} signUpHref={signUpHref} />}
          {view === "codeVerify" && delivery && (
            <CodeVerify identifier={identifier} delivery={delivery} onSignedIn={afterAuth} onChangeIdentifier={() => setView("code")} />
          )}
          {view === "forgot1" && <ForgotStep1 onBack={() => setView("password")} onSent={codeSent("forgot2")} />}
          {view === "forgot2" && delivery && <ForgotStep2 identifier={identifier} delivery={delivery} onSignedIn={afterAuth} />}
          {/* The sign up offer matches the side picked above. */}
          {loginAs === "instructor" ? (
            <p className="lx-sheet-foot">
              Want to teach here? <Link href={signUpHref}>Apply as an instructor</Link>
            </p>
          ) : (
            <p className="lx-sheet-foot">
              New here? <Link href={signUpHref}>Sign up</Link>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}

/**
 * Where to send someone right after logging in.
 * @param user the account that just signed in
 * @param loginAs the side they picked on the log in screen
 * @returns the instructor dashboard or the student home when the account has
 *   that role, otherwise the account's usual first screen.
 */
function landingFor(user: PublicUser, loginAs: LoginAs): string {
  // Picked Instructor and is one: straight to the teaching side.
  if (loginAs === "instructor" && user.roles.includes("instructor")) return "/instructor-dashboard";
  // Picked Student and has a learner role (or is a parent): the student home.
  if (loginAs === "student" && (user.roles.includes("learner") || user.guardian)) return "/home";
  // The pick doesn't match this account: use its usual first screen instead.
  return workspaceHref(user);
}

/**
 * The "I am a Student / Instructor" choice at the top of the log in form.
 * @param value the side currently picked
 * @param onChange called with the newly picked side
 */
function LoginAsPicker({ value, onChange }: { value: LoginAs; onChange: (next: LoginAs) => void }) {
  const options: { key: LoginAs; title: string; line: string; suit: string }[] = [
    { key: "student", title: "Student", line: "Learn and practise", suit: "♣" },
    { key: "instructor", title: "Instructor", line: "Teach my classes", suit: "♦" },
  ];
  return (
    <div className="lx-loginas" role="radiogroup" aria-label="I am logging in as">
      {options.map((o) => (
        <button
          key={o.key}
          type="button"
          role="radio"
          aria-checked={value === o.key}
          className={value === o.key ? "is-on" : undefined}
          onClick={() => onChange(o.key)}
        >
          <span className={`lx-loginas-suit${o.key === "instructor" ? " is-red" : ""}`} aria-hidden>
            {o.suit}
          </span>
          <span className="lx-loginas-text">
            <strong>{o.title}</strong>
            <small>{o.line}</small>
          </span>
        </button>
      ))}
    </div>
  );
}

/**
 * Plain-language line saying where a code was sent.
 * @param delivery the server's reply: channel, masked address, and whether it fell back
 * @param minutes how long the code lasts
 */
function sentLine(delivery: CodeDelivery, minutes: number): string {
  const where = delivery.channel === "email" ? `emailed a 6 digit code to ${delivery.sentTo}` : `texted a 6 digit code to ${delivery.sentTo}`;
  // The first choice failed: say so, so nobody waits for a text that isn't coming.
  if (delivery.fellBack) {
    const missed = delivery.channel === "email" ? "We couldn't text your phone, so we" : "We couldn't email you, so we";
    return `${missed} ${where} instead. It lasts ${minutes} minutes.`;
  }
  return `We ${where}. It lasts ${minutes} minutes.`;
}

/** The follow-up hint under the "sent" line; spam folders only matter for email. */
function sentHint(delivery: CodeDelivery): string {
  return delivery.channel === "email"
    ? "Not in your inbox after a minute? Check your spam or promotions folder."
    : "Texts can take a minute to arrive.";
}

/**
 * Codes go by email only for now (texts can't reach most numbers on the
 * current SMS account; see smsCodesEnabled in authCode.ts). This checks the
 * person typed an email address rather than a phone number or username.
 * @param typed what was typed in the field, already trimmed
 * @returns true when it looks like an email address
 */
function looksLikeEmail(typed: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(typed);
}

/**
 * A problem message in a red-tinted box with a warning mark, so it can't be
 * mistaken for the ordinary help text around it. Screen readers announce it
 * as soon as it appears.
 * @param message the text to show; nothing is shown when it is empty
 */
function ErrorText({ message }: { message: string | null }) {
  if (!message) return null;
  return (
    <div className="lx-alert" role="alert">
      <span className="lx-alert-mark" aria-hidden>!</span>
      <p className="lx-alert-body">{message}</p>
    </div>
  );
}

/**
 * Shown when nobody has an account with what was typed. Explains it in plain
 * words and offers the two ways forward: sign up, or try another email/phone.
 * @param typed what the person typed, repeated back so they can spot a typo
 * @param signUpHref the sign up page matching Student or Instructor
 * @param onTryAgain clears the field so they can type something else
 */
function NoAccountCard({ typed, signUpHref, onTryAgain }: { typed: string; signUpHref: string; onTryAgain: () => void }) {
  return (
    <div className="lx-alert is-big" role="alert">
      <span className="lx-alert-mark" aria-hidden>!</span>
      <div className="lx-alert-body">
        <strong className="lx-alert-title">No account found</strong>
        <p>
          We couldn&apos;t find a BridgeGuru account for <b className="lx-alert-typed">{typed}</b>.
        </p>
        <p>The one time code only logs you in to an account you already have. New here? Sign up first, it takes about a minute.</p>
        <div className="lx-alert-actions">
          <Link className="btn btn-p" href={signUpHref}>
            Sign up
          </Link>
          <button type="button" className="lx-textbtn" onClick={onTryAgain}>
            Try a different email
          </button>
        </div>
      </div>
    </div>
  );
}

/** True when the server said no account matches what was typed. */
function isNoAccount(err: unknown): boolean {
  return err instanceof ApiError && err.status === 404;
}

function PasswordMode({ onSignedIn, onForgot, signUpHref }: { onSignedIn: () => void; onForgot: () => void; signUpHref: string }) {
  const [id, setId] = useState("");
  const [pw, setPw] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null); // what was typed when no account matched
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setMissing(null);
    setBusy(true);
    try {
      await api.login(id.trim(), pw);
      onSignedIn();
    } catch (err) {
      // No such account: show the friendly sign up card instead of a bare error.
      if (isNoAccount(err)) setMissing(id.trim());
      else setError(errorMessage(err));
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
        <input
          value={id}
          aria-invalid={missing ? true : undefined}
          onChange={(e) => {
            setId(e.target.value);
            // Typing again: the old message no longer applies.
            setMissing(null);
            setError(null);
          }}
          placeholder="you@example.com"
        />
      </label>
      <label className="field">
        <span className="lab">
          Password or PIN
        </span>
        <input type="password" maxLength={128} value={pw} onChange={(e) => setPw(e.target.value)} />
      </label>
      <ErrorText message={error} />
      {missing && <NoAccountCard typed={missing} signUpHref={signUpHref} onTryAgain={() => { setMissing(null); setId(""); }} />}
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Log in
      </button>
      <button type="button" className="lx-textbtn" onClick={onForgot}>
        Forgot your password?
      </button>
    </>
  );
}

function CodeMode({
  onCodeSent,
  signUpHref,
}: {
  onCodeSent: (identifier: string, delivery: CodeDelivery) => void;
  signUpHref: string;
}) {
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState<string | null>(null); // what was typed when no account matched
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    setMissing(null);
    const identifier = id.trim();
    // Nothing typed yet: ask for it before calling the server.
    if (!identifier) {
      setError("Enter your email address first.");
      return;
    }
    // A phone number or username: codes only go by email for now.
    if (!looksLikeEmail(identifier)) {
      setError("For now we send one time codes by email only. Enter the email address on your account, or log in with your password.");
      return;
    }
    setBusy(true);
    try {
      const delivery = await api.requestLoginCode(identifier);
      onCodeSent(identifier, delivery);
    } catch (err) {
      // No such account: show the friendly sign up card instead of a bare error.
      if (isNoAccount(err)) setMissing(identifier);
      else setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {/* What this tab does, said up front, apart from any error below. */}
      <p className="lx-sheet-intro">No password needed. We&apos;ll email a 6 digit code to the address on your account.</p>
      <label className="field">
        <span className="lab">
          Email
        </span>
        <input
          type="email"
          autoComplete="email"
          value={id}
          aria-invalid={missing ? true : undefined}
          onChange={(e) => {
            setId(e.target.value);
            // Typing a different email or phone: clear the old message, offer "Send code" again.
            setMissing(null);
            setError(null);
          }}
          placeholder="you@example.com"
        />
      </label>
      <ErrorText message={error} />
      {missing ? (
        <NoAccountCard
          typed={missing}
          signUpHref={signUpHref}
          onTryAgain={() => {
            setMissing(null);
            setId("");
          }}
        />
      ) : (
        <>
          <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
            {busy ? "Sending…" : "Send code"}
          </button>
          <p className="lx-sheet-hint">Child accounts log in with their PIN on the Password tab.</p>
        </>
      )}
    </>
  );
}

function CodeVerify({
  identifier,
  delivery,
  onSignedIn,
  onChangeIdentifier,
}: {
  identifier: string;
  delivery: CodeDelivery;
  onSignedIn: () => void;
  onChangeIdentifier: () => void;
}) {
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
      <p className="lx-sheet-note">{sentLine(delivery, 10)}</p>
      <p className="lx-sheet-note small muted">{sentHint(delivery)}</p>
      <label className="field">
        <span className="lab">
          6 digit code
        </span>
        <input
          className="mono"
          maxLength={6}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
      </label>
      <ErrorText message={error} />
      <button className="btn btn-p" style={{ width: "100%" }} disabled={busy} onClick={submit}>
        Log in
      </button>
      <button type="button" className="lx-textbtn" onClick={onChangeIdentifier}>
        Use a different email
      </button>
    </>
  );
}

function ForgotStep1({ onBack, onSent }: { onBack: () => void; onSent: (identifier: string, delivery: CodeDelivery) => void }) {
  const [id, setId] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const identifier = id.trim();
    if (!identifier) {
      setError("Enter your email address first.");
      return;
    }
    // A phone number or username: reset codes only go by email for now.
    if (!looksLikeEmail(identifier)) {
      setError("For now we send reset codes by email only. Enter the email address on your account.");
      return;
    }
    setBusy(true);
    try {
      const delivery = await api.forgotPassword(identifier);
      onSent(identifier, delivery);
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
          Email
        </span>
        <input type="email" autoComplete="email" value={id} onChange={(e) => setId(e.target.value)} placeholder="you@example.com" />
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

function ForgotStep2({ identifier, delivery, onSignedIn }: { identifier: string; delivery: CodeDelivery; onSignedIn: () => void }) {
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
      <p className="lx-sheet-note">{sentLine(delivery, 15)}</p>
      <p className="lx-sheet-note small muted">{sentHint(delivery)}</p>
      <label className="field">
        <span className="lab">
          6 digit code
        </span>
        <input
          className="mono"
          maxLength={6}
          inputMode="numeric"
          autoComplete="one-time-code"
          placeholder="000000"
          value={code}
          onChange={(e) => setCode(e.target.value)}
        />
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
