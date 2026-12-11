"use client";

// Learner chrome: no sidebar. A slim top bar (back, logo, a few icons) and a
// full-width stage. Home, Play and Learn sit on the green table; every
// feature page opens full screen on the plain background.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "./BrandMark";
import { UserMenu } from "./UserMenu";
import { hubFor, isTablePage } from "@/lib/learnerNav";

export type ThemeMode = "auto" | "light" | "dark";

const THEME_LABEL: Record<ThemeMode, string> = { auto: "Theme: auto", light: "Theme: light", dark: "Theme: dark" };

function BackLink({ pathname }: { pathname: string }) {
  if (pathname === "/home") return <span />;
  const hub = hubFor(pathname);
  const toHub = hub && pathname !== hub.href;
  const href = toHub ? hub.href : "/home";
  const label = toHub ? hub.title : "Home";
  return (
    <Link className="lx-back" href={href}>
      <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden focusable="false"><path d="M12.500 4 6.500 10l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
      {label}
    </Link>
  );
}

export function LearnerShell({ children, unreadCount, theme, onTheme }: {
  children: React.ReactNode;
  unreadCount: number;
  theme: ThemeMode;
  onTheme: () => void;
}) {
  const pathname = usePathname();
  const table = isTablePage(pathname);
  const room = hubFor(pathname)?.key ?? "none";

  return (
    <div id="app" className="lx" data-surface={table ? "table" : "plain"} data-room={room}>
      <header className="lx-topbar">
        <div className="lx-topbar-left"><BackLink pathname={pathname} /></div>
        <Link className="lx-logo" href="/home" aria-label="BridgeGuru home"><BrandMark size={46} /></Link>
        <div className="lx-topbar-right">
          <Link className="lx-icon" href="/progress" aria-label="My progress" title="My progress" aria-current={pathname === "/progress" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false"><path d="M5 20V11M12 20V4M19 20v-6" fill="none" stroke="currentColor" strokeWidth="2.200" strokeLinecap="round" /></svg>
          </Link>
          <Link className="lx-icon" href="/messages" aria-label="Messages" title="Messages" aria-current={pathname === "/messages" ? "page" : undefined}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false"><path d="M4 5h16v11H9l-5 4z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" /></svg>
            {unreadCount > 0 && <span className="lx-dot">{unreadCount > 9 ? "9+" : unreadCount}</span>}
          </Link>
          <button className="lx-icon" type="button" onClick={onTheme} aria-label={THEME_LABEL[theme]} title={THEME_LABEL[theme]}>
            <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden focusable="false"><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" strokeWidth="2" /><path d="M12 4a8 8 0 0 0 0 16z" fill="currentColor" /></svg>
          </button>
          <UserMenu />
        </div>
      </header>
      <main id="stage" className="lx-stage">
        {children}
      </main>
    </div>
  );
}
