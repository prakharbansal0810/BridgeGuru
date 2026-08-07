"use client";
import { useEffect, useRef } from "react";

/**
 * Re-runs `callback` every `intervalMs` while the tab is visible — the
 * light-touch alternative to a WebSocket/SSE push layer this project
 * deliberately doesn't have (see lib/server/messaging/service.ts's header
 * comment: every "live"-looking view here is a plain GET re-run, not a
 * push). Stops polling while the tab is hidden (no point burning requests
 * on a view nobody's looking at) and fires one immediate catch-up call the
 * moment the tab regains focus, rather than waiting up to `intervalMs` for
 * the next tick.
 *
 * Deliberately does NOT call `callback` on mount — every caller already
 * does its own initial load; this hook only adds the repeat.
 */
export function usePollWhileFocused(callback: () => void, intervalMs: number): void {
  const callbackRef = useRef(callback);

  // Keep the ref current without mutating it during render (React refs
  // must only be read/written in effects or event handlers, not render).
  useEffect(() => {
    callbackRef.current = callback;
  }, [callback]);

  useEffect(() => {
    let interval: ReturnType<typeof setInterval> | null = null;

    function start() {
      if (interval) return;
      interval = setInterval(() => callbackRef.current(), intervalMs);
    }
    function stop() {
      if (interval) {
        clearInterval(interval);
        interval = null;
      }
    }
    function onVisibilityChange() {
      if (document.visibilityState === "visible") {
        callbackRef.current(); // catch up immediately on refocus rather than waiting for the next tick
        start();
      } else {
        stop();
      }
    }

    if (document.visibilityState === "visible") start();
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      stop();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [intervalMs]);
}
