"use client";

import Link from "next/link";
import { useSession } from "@/lib/session";

/**
 * Rendered in place of a learner-only page when the visitor is signed in
 * but has no learner role (an instructor or admin, typically).
 *
 * Without this, those pages call `router.replace("/auth")`, and /auth then
 * redirects any signed-in user straight back to "/", so the original click
 * looks like it did nothing. Here we show a clear explanation and a way
 * forward instead. Logged-out visitors still go to /auth (that page renders
 * a real sign-in form for them).
 */
export function RoleNotice({ feature }: { feature: string }) {
  const { myPersonas } = useSession();
  const home = myPersonas[0]?.href ?? "/";
  const label = myPersonas[0]?.label.toLowerCase();
  const asRole = label ? `${/^[aeiou]/.test(label) ? "an" : "a"} ${label}` : null;
  return (
    <>
      <div className="phead">
        <span className="lab">Learner account needed</span>
        <h1>{feature} is for learner accounts</h1>
        <p className="sub">
          You&rsquo;re signed in{asRole ? ` as ${asRole}` : ""}. This is a learner activity &mdash; add a learner
          account to try it, or head back to your workspace.
        </p>
      </div>
      <div className="btn-row" style={{ marginTop: "var(--s4)" }}>
        <Link className="btn btn-p" href={home}>
          Go to my dashboard
        </Link>
        <Link className="btn btn-q" href="/register/learner">
          Add a learner account &rarr;
        </Link>
      </div>
    </>
  );
}
