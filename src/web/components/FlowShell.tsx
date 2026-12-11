"use client";

// Chrome for sign in and sign up: the logo and a way back, nothing else. It
// stays the same whether or not the person is signed in, so finishing a form
// (which signs them in) never swaps the shell and resets the page.

import Link from "next/link";
import { usePathname } from "next/navigation";
import { BrandMark } from "./BrandMark";
import { useSession } from "@/lib/session";
import { workspaceHref } from "@/lib/workspace";

// Pages that lay themselves out edge to edge. The longer instructor, host and
// seeker forms sit in a padded column instead.
const BARE = new Set(["/auth", "/register", "/register/learner", "/register/partner"]);

export function FlowShell({ children }: { children: React.ReactNode }) {
  const { user } = useSession();
  const pathname = usePathname();
  return (
    <div id="app" className="lx lx-flow" data-surface="table">
      <header className="lx-topbar">
        <Link className="lx-logo" href="/" aria-label="BridgeGuru home"><BrandMark size={46} /></Link>
        <Link className="lx-back" href={user ? workspaceHref(user) : "/"}>
          <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden focusable="false"><path d="M12.500 4 6.500 10l6 6" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" /></svg>
          {user ? "Home" : "Back"}
        </Link>
      </header>
      {BARE.has(pathname) ? (
        <main id="stage" className="lx-stage is-bare">{children}</main>
      ) : (
        <main id="stage" className="lx-stage"><div className="lx-legacy">{children}</div></main>
      )}
    </div>
  );
}
