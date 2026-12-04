"use client";

// Chrome for signed-out visitors on the front door: no rail, just the logo and
// a way in, over the same green table the learner rooms use.

import Link from "next/link";
import { BrandMark } from "./BrandMark";

export function VisitorShell({ children }: { children: React.ReactNode }) {
  return (
    <div id="app" className="lx lx-visitor" data-surface="table">
      <header className="lx-topbar">
        <Link className="lx-logo" href="/" aria-label="BridgeGuru home"><BrandMark size={34} /></Link>
        <nav className="lx-visitor-nav" aria-label="Account">
          <Link className="lx-link" href="/register/instructor">Instructors</Link>
          <Link className="lx-link" href="/auth">Log in</Link>
          <Link className="lx-pill" href="/register">Sign up</Link>
        </nav>
      </header>
      <main id="stage" className="lx-stage">{children}</main>
    </div>
  );
}
