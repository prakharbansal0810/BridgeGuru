"use client";

// The page shell: left rail nav, mobile drawer, theme toggle. Ported from
// shared/nav.js's initShell() — the DOM-building/event-wiring imperative
// code becomes ordinary React state/JSX; the role-resolution and nav-table
// logic is unchanged.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "./BrandMark";
import { FlowShell } from "./FlowShell";
import { LearnerShell } from "./LearnerShell";
import { UserMenu } from "./UserMenu";
import { VisitorShell } from "./VisitorShell";
import { api } from "@/lib/api";
import { NAV, type NavRoleKey } from "@/lib/nav";
import { usePollWhileFocused } from "@/lib/usePoll";
import { useSession } from "@/lib/session";

type ThemeMode = "auto" | "light" | "dark";
const THEME_ORDER: ThemeMode[] = ["auto", "light", "dark"];
const RAIL_COLLAPSED_KEY = "bridgeguru:railCollapsed";
const THEME_KEY = "bridgeguru:theme";
const POLL_MS = 20_000;

function primaryRole(
  isChild: boolean,
  hasRole: (r: "learner" | "instructor" | "host" | "seeker" | "admin") => boolean
): NavRoleKey {
  if (isChild) return "child";
  if (hasRole("learner")) return "learner";
  if (hasRole("seeker")) return "seeker";
  if (hasRole("instructor")) return "instructor";
  if (hasRole("host")) return "host";
  if (hasRole("admin")) return "admin";
  return "visitor";
}

export function AppShell({ children, roleOverride }: { children: React.ReactNode; roleOverride?: NavRoleKey }) {
  const { isSignedIn, isChild, hasRole, myPersonas, loading } = useSession();
  const pathname = usePathname();
  const [railOpen, setRailOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("auto");
  // Desktop-only sidebar collapse (mobile already has its own drawer via
  // railOpen/rail-toggle above) — remembered across visits, not just this
  // session, the same way theme already persists via localStorage.
  const [collapsed, setCollapsed] = useState(false);
  // Polled on mount/navigation and every POLL_MS while the tab is
  // focused (see lib/usePoll.ts), not pushed — see
  // lib/server/messaging/service.ts's header comment on why this project
  // doesn't have a real-time layer to push this instead.
  const [unreadCount, setUnreadCount] = useState(0);

  // Applies the current theme to the DOM. Deliberately does NOT also
  // persist to localStorage here — an effect keyed on `theme` fires again
  // on the very mount where the restore-effect below calls setTheme() to
  // apply a saved value, and in dev StrictMode's double-invoke-effects
  // pass (both invocations share the same pre-update `theme` closure,
  // since no re-render has happened between them yet) that ordering makes
  // it easy to have this effect re-write the OLD value over the one just
  // restored. Writing only from the click handler itself (below) sidesteps
  // that race entirely — persistence happens once, at the moment of the
  // actual user action, never as a side effect of restoring a saved value.
  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem(RAIL_COLLAPSED_KEY) === "1") setCollapsed(true);
    // Restore a previously-chosen theme — this was previously a stale
    // comment's promise, not actual code: `theme` only ever initialized to
    // "auto" and nothing ever read it back, so a user's explicit light/dark
    // choice silently reset on every navigation/reload.
    const saved = localStorage.getItem(THEME_KEY);
    if (saved === "light" || saved === "dark" || saved === "auto") {
      setTheme(saved);
    }
  }, []);

  useEffect(() => {
    localStorage.setItem(RAIL_COLLAPSED_KEY, collapsed ? "1" : "0");
  }, [collapsed]);

  useEffect(() => {
    if (!isSignedIn) {
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setUnreadCount(0);
      return;
    }
    api.unreadCount().then(setUnreadCount, () => undefined);
  }, [isSignedIn, pathname]);

  usePollWhileFocused(
    isSignedIn ? () => api.unreadCount().then(setUnreadCount, () => undefined) : () => {},
    POLL_MS
  );

  // Auth-dependent chrome (nav table, switch-role, add-role) only settles
  // once session bootstrap resolves — render the visitor rail meanwhile
  // rather than flashing an empty shell.
  const role = roleOverride ?? primaryRole(isChild, hasRole);
  const def = NAV[role] ?? NAV.visitor;

  // Sign in and sign up share one bare shell, signed in or not, so the page
  // keeps its state when a form finishes and the session flips.
  if ((pathname === "/auth" || pathname.startsWith("/register")) && !roleOverride) {
    return <FlowShell>{loading ? null : children}</FlowShell>;
  }

  // Learners (and child accounts) get the sidebar-free chrome. Every other
  // role keeps the rail below.
  if (isSignedIn && (role === "learner" || role === "child")) {
    return (
      <LearnerShell
        unreadCount={unreadCount}
        theme={theme}
        onTheme={() => {
          const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
          setTheme(next);
          localStorage.setItem(THEME_KEY, next);
        }}
      >
        {loading ? <p className="small dim">Loading&hellip;</p> : children}
      </LearnerShell>
    );
  }

  // The front door for signed-out visitors: a chrome-free table, no rail. While
  // the session is still loading it stays empty so a signed-in visitor never
  // sees the landing flash before the redirect.
  if (!isSignedIn && pathname === "/" && !roleOverride) {
    return <VisitorShell>{loading ? null : children}</VisitorShell>;
  }

  const others = isSignedIn ? myPersonas.filter((p) => p.key !== role) : [];
  const addLinks: [string, string][] = [];
  if (isSignedIn && role !== "child") {
    if (!hasRole("instructor")) addLinks.push(["/register/instructor", "+ Become an instructor"]);
    if (!hasRole("host")) addLinks.push(["/register/host", "+ Become a partner host"]);
  }

  function closeRail() {
    setRailOpen(false);
  }

  return (
    <div id="app">
      <UserMenu />
      <div className="mobile-topbar">
        <BrandMark size={40} />
        <button
          className="rail-toggle"
          aria-expanded={railOpen}
          aria-controls="rail"
          onClick={() => setRailOpen((v) => !v)}
        >
          Menu
        </button>
      </div>
      <div id="railScrim" className={railOpen ? "on" : ""} onClick={closeRail} />
      {collapsed && (
        <button
          className="rail-expand-btn"
          onClick={() => setCollapsed(false)}
          aria-label="Expand navigation"
          title="Expand navigation"
        >
          &rsaquo;
        </button>
      )}
      <nav
        id="rail"
        aria-label="Primary"
        className={[railOpen ? "rail-open" : "", collapsed ? "rail-collapsed" : ""].filter(Boolean).join(" ")}
      >
        <div className="rail-brand">
          <BrandMark size={50} />
          <button
            className="rail-collapse-btn"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse navigation"
            title="Collapse navigation"
          >
            &lsaquo;
          </button>
        </div>
        <div className="rail-theme">
          <button
            className="role-btn"
            onClick={() => {
              const next = THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length];
              setTheme(next);
              localStorage.setItem(THEME_KEY, next);
            }}
          >
            <span className="rname">Theme</span>
            <span className="rsub">{theme}</span>
          </button>
        </div>
        {def.sections.map((section, i) => (
          <div className="rail-group" key={section.label ?? `s${i}`}>
            {section.label && <span className="lab">{section.label}</span>}
            {section.items.map(([href, label]) => (
              <Link
                key={href}
                className="rail-link"
                href={href}
                aria-current={pathname === href ? "true" : "false"}
                onClick={closeRail}
              >
                <span className="tick" />
                {label}
                {href === "/messages" && unreadCount > 0 && <span className="pill">{unreadCount}</span>}
              </Link>
            ))}
          </div>
        ))}
        {others.length > 0 && (
          <div className="rail-group">
            <span className="lab">Switch role</span>
            {others.map((p) => (
              <Link key={p.key} className="rail-link" href={p.href} onClick={closeRail}>
                <span className="tick" />
                {p.label}
              </Link>
            ))}
          </div>
        )}
        {addLinks.length > 0 && (
          <div className="rail-group">
            <span className="lab">Add a role</span>
            {addLinks.map(([href, label]) => (
              <Link key={href} className="rail-link" href={href} onClick={closeRail}>
                <span className="tick" />
                {label}
              </Link>
            ))}
          </div>
        )}
      </nav>
      <div id="stage">
        <div className="stage-inner">{loading ? <p className="small dim">Loading&hellip;</p> : children}</div>
      </div>
    </div>
  );
}
