import Link from "next/link";

// Ported from src/frontend/screens/visitor-home.html — a static page (no
// auth/data dependency), so no client component needed.
export default function Home() {
  return (
    <>
      <div className="phead">
        <span className="lab">Home</span>
        <h1>Bridge, taught by people who play it</h1>
        <p className="sub">
          Find a teacher who fits how you want to learn, or find someone to play with. Two minutes to register, no
          payment details needed to try this build.
        </p>
      </div>
      <div className="grid g-2">
        <Link className="pick" href="/find-instructor">
          <span className="lab">For learners</span>
          <h3 style={{ marginTop: "var(--s2)" }}>Learn with a teacher</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            One-to-one, or a small group. Book a real open class and start.
          </p>
          <span className="btn btn-p btn-sm" style={{ marginTop: "var(--s3)", display: "inline-block" }}>
            Find an instructor &rarr;
          </span>
        </Link>
        <Link className="pick" href="/register/instructor">
          <span className="lab">For teachers</span>
          <h3 style={{ marginTop: "var(--s2)" }}>Teach on BridgeGuru</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            An annual activation fee, then 10% per class. Broadcast a real schedule.
          </p>
          <span className="btn btn-sm" style={{ marginTop: "var(--s3)", display: "inline-block" }}>
            Register as an instructor &rarr;
          </span>
        </Link>
        <Link className="pick" href="/find-partner">
          <span className="lab">For players &middot; find</span>
          <h3 style={{ marginTop: "var(--s2)" }}>Find a partner</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            For a club night, a tournament, or regular online practice.
          </p>
          <span className="btn btn-p btn-sm" style={{ marginTop: "var(--s3)", display: "inline-block" }}>
            Find a partner &rarr;
          </span>
        </Link>
        <Link className="pick" href="/register/host">
          <span className="lab">For players &middot; be found</span>
          <h3 style={{ marginTop: "var(--s2)" }}>Get discovered as a partner</h3>
          <p className="small muted" style={{ marginTop: "var(--s2)" }}>
            Publish a schedule and a per-session fee.
          </p>
          <span className="btn btn-sm" style={{ marginTop: "var(--s3)", display: "inline-block" }}>
            Register as a host &rarr;
          </span>
        </Link>
      </div>
    </>
  );
}
