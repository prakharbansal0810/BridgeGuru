"use client";

import { useCardView, type CardView } from "@/lib/cardView";
import { useSession } from "@/lib/session";

// A small, always-present personalisation control: how a hand of cards is
// laid out on any deal board. Sits just under the account avatar (top
// right) and is shown to everyone, signed in or not — it's a per-device
// preference, not account data.
export function CardViewControl() {
  const [view, setView] = useCardView();
  const { isSignedIn } = useSession();
  return (
    <div
      className="cardview-control"
      style={{ top: isSignedIn ? 58 : 14 }}
      role="group"
      aria-label="Card layout"
      title="Card layout on deal boards"
    >
      {(["fanned", "stacked"] as CardView[]).map((v) => (
        <button key={v} type="button" aria-pressed={view === v} onClick={() => setView(v)}>
          {v === "fanned" ? "Fan" : "Stack"}
        </button>
      ))}
    </div>
  );
}
