"use client";

// Proactive "verify to unlock this" banner — shown before an unverified
// user attempts a gated action (booking, applying, messaging), rather than
// only reacting to the 403 that lib/server/session.ts's assertVerified
// throws. Renders nothing once the account is verified (or exempt, e.g. a
// child account — see useSession's isVerified for the exact rule).
import Link from "next/link";

export function VerifyNotice({ action }: { action: string }) {
  return (
    <div
      className="note"
      role="alert"
      style={{ borderLeftColor: "var(--warn)", background: "var(--warn-wash)", marginBottom: "var(--s4)" }}
    >
      <h4>&#128274; Verify your account to {action}</h4>
      <p>
        Confirm your email or phone number first — it only takes a minute.{" "}
        <Link href="/account">Go to my account</Link>
      </p>
    </div>
  );
}
