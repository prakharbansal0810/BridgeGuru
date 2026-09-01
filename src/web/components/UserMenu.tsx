"use client";

// Top-right avatar menu (observation from live user testing: no way to see
// who you're signed in as, or reach your own profile, without going
// through the left rail). Fixed-position rather than folded into a header
// bar — this app's shell is a left rail with no persistent top bar on
// desktop (see AppShell.tsx), so a header-anchored menu isn't structurally
// available; a floating top-right button is the same pattern the existing
// rail-collapse/rail-expand buttons already use.
//
// Also the only place "My profile"/"Log out" live — the left rail's
// bottom-left rail-foot used to duplicate both (as "My account" and its
// own "Log out"), which was redundant now that this menu exists; removed
// there per direct user request, this is the one place for both now.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { api } from "@/lib/api";
import { useCardView, type CardView } from "@/lib/cardView";
import { hue } from "@/lib/format";
import { fmtNextClass, nextFromDatedOccurrences, nextFromWeeklyBookings, type NextClassEntry } from "@/lib/nextClass";
import { useSession } from "@/lib/session";

function initials(name: string): string {
  const parts = name.trim().split(/\s+/);
  const first = parts[0]?.[0] ?? "?";
  const last = parts.length > 1 ? parts[parts.length - 1][0] : "";
  return (first + last).toUpperCase();
}

async function fetchNextClass(role: "learner" | "instructor" | "seeker" | "host"): Promise<NextClassEntry | null> {
  if (role === "learner") {
    const sessions = await api.learnerSessions();
    return nextFromDatedOccurrences(sessions, (s) => s.instructorName);
  }
  if (role === "instructor") {
    const occurrences = await api.instructorOccurrences();
    return nextFromDatedOccurrences(occurrences, (o) => `Class · ${o.roster.length} learner${o.roster.length === 1 ? "" : "s"}`);
  }
  if (role === "seeker") {
    const bookings = await api.seekerBookings();
    return nextFromWeeklyBookings(bookings, (b) => b.hostName);
  }
  const occurrences = await api.hostOccurrences();
  return nextFromWeeklyBookings(occurrences, (o) => `Session · ${o.roster.length} seeker${o.roster.length === 1 ? "" : "s"}`);
}

export function UserMenu() {
  const { user, isSignedIn, isChild, hasRole, logout } = useSession();
  const [cardView, setCardView] = useCardView();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [nextClass, setNextClass] = useState<NextClassEntry | null | undefined>(undefined); // undefined = not loaded yet
  const [loadError, setLoadError] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    function onOutside(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onOutside);
    return () => document.removeEventListener("mousedown", onOutside);
  }, []);

  useEffect(() => {
    if (!open || nextClass !== undefined || isChild) return;
    const role = hasRole("learner")
      ? "learner"
      : hasRole("seeker")
        ? "seeker"
        : hasRole("instructor")
          ? "instructor"
          : hasRole("host")
            ? "host"
            : null;
    if (!role) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setNextClass(null);
      return;
    }
    fetchNextClass(role).then(setNextClass, () => setLoadError(true));
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only fetch once per mount, on first open
  }, [open]);

  if (!isSignedIn || !user) return null;

  const h = hue(user.displayName);

  async function handleLogout() {
    setOpen(false);
    await logout();
    router.push("/auth");
  }

  return (
    <div ref={ref} className="user-menu-anchor">
      <button
        onClick={() => setOpen((v) => !v)}
        aria-label="Account menu"
        aria-expanded={open}
        className="user-menu-avatar"
        style={{ background: `hsl(${h},58%,88%)`, color: `hsl(${h},60%,28%)` }}
      >
        {initials(user.displayName)}
      </button>
      {open && (
        <div className="panel user-menu-dropdown" style={{ boxShadow: "0 4px 16px rgba(0,0,0,.15)" }}>
          <div className="panel-b">
            <p style={{ fontWeight: 700 }}>{user.displayName}</p>
            <p className="small dim" style={{ marginTop: 2 }}>
              {user.roles.join(", ") || "visitor"}
            </p>
            <div style={{ borderTop: "1px solid var(--rule)", margin: "var(--s3) 0" }} />
            <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
              Next class
            </span>
            {isChild ? (
              <p className="small dim">See your schedule on the dashboard.</p>
            ) : nextClass === undefined ? (
              <p className="small dim">Loading&hellip;</p>
            ) : loadError ? (
              <p className="small dim">Couldn&rsquo;t load.</p>
            ) : nextClass === null ? (
              <p className="small dim">Nothing upcoming.</p>
            ) : (
              <p className="small">{fmtNextClass(nextClass)}</p>
            )}
            <div style={{ borderTop: "1px solid var(--rule)", margin: "var(--s3) 0" }} />
            <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
              Card layout
            </span>
            <div role="group" aria-label="Card layout on deal boards" style={{ display: "flex", gap: "var(--s2)" }}>
              {(["stacked", "fanned"] as CardView[]).map((v) => (
                <button
                  key={v}
                  type="button"
                  className="role-btn"
                  aria-pressed={cardView === v}
                  style={{ flex: 1, justifyContent: "center", border: "1px solid var(--rule)" }}
                  onClick={() => setCardView(v)}
                >
                  <span className="rname">{v === "stacked" ? "Stacked" : "Fanned"}</span>
                </button>
              ))}
            </div>
            <div style={{ borderTop: "1px solid var(--rule)", margin: "var(--s3) 0" }} />
            <Link href="/account" className="role-btn" style={{ width: "100%" }} onClick={() => setOpen(false)}>
              <span className="rname">My profile</span>
            </Link>
            <button className="role-btn" style={{ width: "100%", marginTop: "var(--s2)" }} onClick={handleLogout}>
              <span className="rname">Log out</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
