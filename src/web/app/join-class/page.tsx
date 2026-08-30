"use client";

import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import { ApiError, api, type JoinAccess } from "@/lib/api";
import { useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

declare global {
  interface Window {
    JitsiMeetExternalAPI?: new (domain: string, options: Record<string, unknown>) => unknown;
  }
}

/**
 * Ported from src/frontend/screens/join-class.html — deliberately outside
 * the (shell) route group (see app/(shell)/layout.tsx), so it renders
 * without the rail nav: a full-viewport video page, same as the legacy
 * page's own <style> override.
 *
 * Unlike the original prototype (which computed the room name client-side
 * from a decoded token), this page never computes or guesses a room. It
 * asks the real backend "am I allowed into this specific class" (GET
 * /instructors/:id/occurrences/:slot/:date/join) and only ever embeds
 * whatever room that endpoint hands back — a 403/404 there means a clean
 * "can't open this class" fallback, not a guess at a room name.
 */
export default function JoinClassPage() {
  return (
    <Suspense>
      <JoinClassInner />
    </Suspense>
  );
}

function Fallback({ message }: { message: string }) {
  return (
    <div style={{ padding: "var(--s6) var(--s5)", maxWidth: 520 }}>
      <div className="phead">
        <span className="lab">Class</span>
        <h1>Can&rsquo;t open this class</h1>
        <p className="sub">{message}</p>
      </div>
      <Link className="btn btn-p" href="/">
        Back to {BRAND_NAME}
      </Link>
    </div>
  );
}

function JoinClassInner() {
  const params = useSearchParams();
  const { isSignedIn, loading } = useSession();
  const instrId = params.get("instr");
  const slotIndex = params.get("slot");
  const date = params.get("date");

  const [access, setAccess] = useState<JoinAccess | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [left, setLeft] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const apiRef = useRef<{ dispose?: () => void } | null>(null);
  const [attempt, setAttempt] = useState(0);

  // Access-check on mount, gated on session resolving first — the same
  // "load once" pattern as lib/session.tsx's bootstrap fetch, not a
  // render-triggered cascade. Several early-return setState calls below,
  // hence one disable covering the whole effect rather than a per-line one.
  /* eslint-disable react-hooks/set-state-in-effect */
  useEffect(() => {
    if (loading) return;
    if (!isSignedIn) {
      setErrorMessage("You need to be signed in to join a class.");
      return;
    }
    if (!instrId || slotIndex === null || !date) {
      setErrorMessage("This class link isn’t valid — it may have been typed or copied incorrectly.");
      return;
    }
    api.joinClass(instrId, +slotIndex, date).then(setAccess, (err: unknown) => {
      const status = err instanceof ApiError ? err.status : null;
      setErrorMessage(status === 403 ? "You’re not part of this class." : "This class no longer exists.");
    });
  }, [loading, isSignedIn, instrId, slotIndex, date]);
  /* eslint-enable react-hooks/set-state-in-effect */

  useEffect(() => {
    if (!access || !rootRef.current || left) return;
    let disposed = false;

    // `access.domain` is "8x8.vc" once JaaS is configured server-side, a
    // self-hosted Jitsi if VIDEO_JITSI_DOMAIN is set, or the "meet.jit.si"
    // fallback otherwise — external_api.js has to be loaded from whichever
    // domain the call connects to. `access.jwt` is only non-null for JaaS.
    const load = () => {
      if (window.JitsiMeetExternalAPI) return Promise.resolve();
      return new Promise<void>((resolve, reject) => {
        const script = document.createElement("script");
        script.src = `https://${access.domain}/external_api.js`;
        script.onload = () => resolve();
        script.onerror = () => reject(new Error("load"));
        document.body.appendChild(script);
      });
    };

    load().then(() => {
      if (disposed || !window.JitsiMeetExternalAPI || !rootRef.current) return;
      const jitsi = new window.JitsiMeetExternalAPI(access.domain, {
        roomName: access.roomName,
        parentNode: rootRef.current,
        width: "100%",
        height: "100%",
        ...(access.jwt ? { jwt: access.jwt } : {}),
        configOverwrite: { subject: access.subject, prejoinPageEnabled: true, hideConferenceSubject: false },
        interfaceConfigOverwrite: { SHOW_JITSI_WATERMARK: false, SHOW_WATERMARK_FOR_GUESTS: false },
      }) as { dispose?: () => void; addListener?: (e: string, cb: () => void) => void };
      apiRef.current = jitsi;
      // A dropped call — the meet.jit.si demo cap, a network blip, or the
      // user leaving — turns into a one-click Rejoin rather than a dead page.
      jitsi.addListener?.("readyToClose", () => setLeft(true));
      jitsi.addListener?.("videoConferenceLeft", () => setLeft(true));
    }, () => setErrorMessage("The video provider didn’t load — check your connection and try again."));

    return () => {
      disposed = true;
      try { apiRef.current?.dispose?.(); } catch { /* already gone */ }
      apiRef.current = null;
    };
  }, [access, left, attempt]);

  if (errorMessage) return <Fallback message={errorMessage} />;
  if (!access) return null;

  return (
    <div style={{ height: "100vh", margin: 0, display: "flex", flexDirection: "column" }}>
      <div
        style={{
          padding: "var(--s3) var(--s4)",
          borderBottom: "1px solid var(--rule)",
          display: "flex",
          alignItems: "center",
          gap: "var(--s4)",
          flexWrap: "wrap",
          background: "var(--surface)",
          flex: "0 0 auto",
        }}
      >
        <span style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--accent)", fontWeight: 800, fontSize: 15, flex: "0 0 auto" }}>
          {BRAND_NAME}
        </span>
        <div style={{ flex: "1 1 260px", minWidth: 0 }}>
          <span className="lab" style={{ display: "block", marginBottom: 2 }}>
            Class
          </span>
          <h1 style={{ fontSize: "var(--fs-h2)", margin: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
            {access.subject}
          </h1>
        </div>
        <a className="btn btn-q btn-sm" href={access.isInstructor ? "/instructor-dashboard" : "/learner-dashboard"}>
          &larr; Back to {BRAND_NAME}
        </a>
      </div>
      {access.mode === "public_demo" && (
        <div className="note" style={{ margin: "var(--s4) var(--s4) 0", borderLeftColor: "var(--warn)", background: "var(--warn-wash)" }}>
          <h4>Heads up: the public demo video server drops calls after about 5 minutes</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            This deployment isn’t configured with its own video provider yet, so it’s using Jitsi’s free demo server
            (meet.jit.si), which ends embedded calls after ~5 minutes. If you get disconnected, use <b>Rejoin</b> to come
            straight back — the room stays the same.{" "}
            {access.isInstructor && "Ask your administrator to set JAAS_* credentials or VIDEO_JITSI_DOMAIN (see the deploy runbook) to remove the cap."}
          </p>
        </div>
      )}
      <div className="note" style={{ margin: "var(--s4) var(--s4) 0" }}>
        <h4>{access.isInstructor ? "Starting this room for the first time?" : "Joining before your instructor?"}</h4>
        <p className="small" style={{ marginTop: "var(--s2)" }}>
          {access.isInstructor
            ? // The Google/GitHub moderator-login prompt is meet.jit.si's own
              // anti-abuse check when no JWT is presented — JaaS grants
              // moderator status straight from the JWT's own claim instead,
              // so it never shows once access.jwt is set.
              access.jwt
              ? "You’ll join as the moderator automatically — no extra sign-in needed."
              : `The video provider (Jitsi Meet) may ask you to sign in with a personal Google or GitHub account to confirm you’re the host — that’s their own anti-abuse check, separate from your ${BRAND_NAME} login.`
            : "You may briefly see “waiting for the moderator” until your instructor starts the room — no action needed."}
        </p>
      </div>
      {left ? (
        <div style={{ flex: "1 1 auto", display: "grid", placeItems: "center", padding: "var(--s6)" }}>
          <div style={{ textAlign: "center", maxWidth: 420 }}>
            <div className="phead"><span className="lab">Class</span><h1>You left the call</h1>
              <p className="sub">The video ended{access.mode === "public_demo" ? " — the demo server’s 5-minute cap, or you closed it" : ""}. The room is still open; rejoin any time while the class is running.</p>
            </div>
            <div className="btn-row" style={{ justifyContent: "center" }}>
              <button className="btn btn-p" onClick={() => { setLeft(false); setAttempt((n) => n + 1); }}>Rejoin</button>
              <a className="btn btn-q" href={access.isInstructor ? "/instructor-dashboard" : "/learner-dashboard"}>Leave for good</a>
            </div>
          </div>
        </div>
      ) : (
        <div ref={rootRef} style={{ flex: "1 1 auto", minHeight: 0 }} />
      )}
    </div>
  );
}
