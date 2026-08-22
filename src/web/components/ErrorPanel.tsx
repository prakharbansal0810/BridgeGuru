import { ApiError } from "@/lib/api";
import { BRAND_NAME } from "@/lib/brand";

// Shared "something went wrong" renderer — ported from shared/data.js's
// errorPanel(). Every page's async load uses this on a caught error.
export function ErrorPanel({ error }: { error: unknown }) {
  const message =
    error instanceof ApiError || error instanceof Error
      ? error.message
      : `Something went wrong talking to the ${BRAND_NAME} API.`;
  return (
    <div className="note" style={{ borderLeftColor: "var(--warn)" }}>
      <h4>Couldn&rsquo;t load this page</h4>
      <p className="small" style={{ marginTop: "var(--s2)" }}>
        {message} If the dev server isn&rsquo;t running, see <code className="mono">src/web/README.md</code>.
      </p>
    </div>
  );
}
