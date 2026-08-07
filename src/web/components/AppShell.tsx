"use client";

// The page shell: left rail nav, mobile drawer, theme toggle. Ported from
// shared/nav.js's initShell() — the DOM-building/event-wiring imperative
// code becomes ordinary React state/JSX; the role-resolution and nav-table
// logic is unchanged.

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Logo } from "./Logo";
import { NAV, type NavRoleKey } from "@/lib/nav";
import { useSession } from "@/lib/session";

type ThemeMode = "auto" | "light" | "dark";
const THEME_ORDER: ThemeMode[] = ["auto", "light", "dark"];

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

  useEffect(() => {
    if (theme === "auto") document.documentElement.removeAttribute("data-theme");
    else document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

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
      <div className="mobile-topbar">
        <Logo className="logo" size={26} />
        <span className="bname">
          Bridge<i>Guru</i>
        </span>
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
      <nav id="rail" aria-label="Primary" className={railOpen ? "rail-open" : ""}>
        <div className="rail-brand">
          <Logo className="logo" size={34} />
          <div>
            <div className="bname">
              Bridge<i>Guru</i>
            </div>
          </div>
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
