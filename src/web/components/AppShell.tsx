"use client";

// The page shell: left rail nav, mobile drawer, theme toggle. Ported from
// shared/nav.js's initShell() — the DOM-building/event-wiring imperative
// code becomes ordinary React state/JSX; the role-resolution and nav-table
// logic is unchanged.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { BrandMark } from "./BrandMark";
import { UserMenu } from "./UserMenu";
import { api } from "@/lib/api";
import { NAV, type NavRoleKey } from "@/lib/nav";
import { useSession } from "@/lib/session";

type ThemeMode = "auto" | "light" | "dark";
const THEME_ORDER: ThemeMode[] = ["auto", "light", "dark"];
const RAIL_COLLAPSED_KEY = "bridgeguru:railCollapsed";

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
  const { isSignedIn, isChild, hasRole, myPersonas, logout, loading } = useSession();
  const pathname = usePathname();
  const router = useRouter();
  const [railOpen, setRailOpen] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>("auto");
  // Desktop-only sidebar collapse (mobile already has its own drawer via
  // railOpen/rail-toggle above) — remembered across visits, not just this
  // session, the same way theme already persists via localStorage.
  const [collapsed, setCollapsed] = useState(false);
  // Polled on mount/navigation, not pushed — see
  // lib/server/messaging/service.ts's header comment on why this project
  // doesn't have a real-time layer to push this instead.
  const [unreadCount, setUnreadCount] = useState(0);

  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (localStorage.getItem(RAIL_COLLAPSED_KEY) === "1") setCollapsed(true);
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

  // Auth-dependent chrome (nav table, switch-role, add-role) only settles
  // once session bootstrap resolves — render the visitor rail meanwhile
  // rather than flashing an empty shell.
  const role = roleOverride ?? primaryRole(isChild, hasRole);
  const def = NAV[role] ?? NAV.visitor;

  const others = isSignedIn ? myPersonas.filter((p) => p.key !== role) : [];
  const addLinks: [string, string][] = [];
  if (isSignedIn && role !== "child") {
    if (!hasRole("instructor")) addLinks.push(["/register/instructor", "+ Become an instructor"]);
    if (!hasRole("host")) addLinks.push(["/register/host", "+ Become a partner host"]);
  }

  function closeRail() {
    setRailOpen(false);
  }

  async function handleLogout() {
    await logout();
    router.push("/auth");
  }

  return (
    <div id="app">
      <UserMenu />
      <div className="mobile-topbar">
        <BrandMark size={34} />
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
          <BrandMark size={42} />
          <button
            className="rail-collapse-btn"
            onClick={() => setCollapsed(true)}
            aria-label="Collapse navigation"
            title="Collapse navigation"
          >
            &lsaquo;
          </button>
        </div>
        <div className="rail-group">
          <span className="lab">{def.label}</span>
          {def.items.map(([href, label]) => (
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
        <div className="rail-foot">
          <button
            className="role-btn"
            onClick={() => setTheme(THEME_ORDER[(THEME_ORDER.indexOf(theme) + 1) % THEME_ORDER.length])}
          >
            <span className="rname">Theme</span>
            <span className="rsub">{theme}</span>
          </button>
          {isSignedIn && !isChild && (
            <Link className="role-btn" href="/account" onClick={closeRail}>
              <span className="rname">My account</span>
            </Link>
          )}
          {isSignedIn && (
            <button className="role-btn" onClick={handleLogout}>
              <span className="rname">Log out</span>
            </button>
          )}
        </div>
      </nav>
      <div id="stage">
        <div className="stage-inner">{loading ? <p className="small dim">Loading&hellip;</p> : children}</div>
      </div>
    </div>
  );
}
