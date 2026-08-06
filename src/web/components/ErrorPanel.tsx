import { ApiError } from "@/lib/api";

// Shared "something went wrong" renderer — ported from shared/data.js's
// errorPanel(). Every page's async load uses this on a caught error.
export function ErrorPanel({ error }: { error: unknown }) {
  const message =
    error instanceof ApiError || error instanceof Error
      ? error.message
      : "Something went wrong talking to the BridgeGuru API.";
  return (
    <div className="note" style={{ borderLeftColor: "var(--warn)" }}>
      <h4>Couldn&rsquo;t load this page</h4>
      <p className="small" style={{ marginTop: "var(--s2)" }}>
        {message} If the API server isn&rsquo;t running, see{" "}
        <code className="mono">src/backend/README.md</code>&rsquo;s &ldquo;Run the full stack&rdquo; section.
      </p>
    </div>
  );
}
