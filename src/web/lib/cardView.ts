"use client";

import { useCallback, useEffect, useState } from "react";

// How a hand of cards is laid out on every deal board. A per-user
// preference, remembered in localStorage the same way the theme is
// (components/AppShell.tsx) — so it also works for a logged-out guest
// playing the daily deal, with no schema or round-trip.

export type CardView = "fanned" | "stacked";
const KEY = "bridgeguru:cardview";
const DEFAULT: CardView = "stacked";

function read(): CardView {
  if (typeof window === "undefined") return DEFAULT;
  try {
    const v = window.localStorage.getItem(KEY);
    return v === "stacked" || v === "fanned" ? v : DEFAULT;
  } catch {
    return DEFAULT;
  }
}

/**
 * The current card-view preference and a setter that persists it. All
 * mounted `useCardView` consumers stay in sync via a storage event, so
 * the board toggle and the Account-page control update each other.
 */
export function useCardView(): [CardView, (next: CardView) => void] {
  const [view, setView] = useState<CardView>(DEFAULT);

  useEffect(() => {
    // Hydrate from storage after mount, not during render — the server has
    // no localStorage, so reading it in the initializer would risk a
    // hydration mismatch (same reason the theme restore does this).
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setView(read());
    const onChange = (e: StorageEvent) => {
      if (e.key === KEY || e.key === null) setView(read());
    };
    const onLocal = () => setView(read());
    window.addEventListener("storage", onChange);
    window.addEventListener("bridgeguru:cardview", onLocal);
    return () => {
      window.removeEventListener("storage", onChange);
      window.removeEventListener("bridgeguru:cardview", onLocal);
    };
  }, []);

  const set = useCallback((next: CardView) => {
    setView(next);
    try {
      window.localStorage.setItem(KEY, next);
      window.dispatchEvent(new Event("bridgeguru:cardview"));
    } catch {
      /* private mode / storage disabled — the in-memory value still applies */
    }
  }, []);

  return [view, set];
}
