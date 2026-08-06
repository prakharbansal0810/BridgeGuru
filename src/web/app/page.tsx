// Placeholder root page — replaced by the ported visitor-home screen in the
// "port screens batch 1" pass (task #31). This exists only so the app builds
// and runs while the app shell / API client / nav are being wired up.
export default function Home() {
  return (
    <main style={{ padding: "var(--s6)" }}>
      <p className="lab">bridgeos</p>
      <h1>Stage A scaffold is up.</h1>
      <p className="muted">Screens are being ported one at a time — see the task list.</p>
    </main>
  );
}
