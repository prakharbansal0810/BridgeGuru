"use client";

// Click-to-zoom for playing cards, app-wide. Mounted once in the root layout,
// it listens for clicks on any card picture (the card faces under
// /cards/*.svg) and shows that card enlarged in a simple overlay, so small
// cards on the table, in lessons and in drills can be read at a glance.
//
// A card that can be played right now keeps its normal behaviour: clicking
// it plays it. Only cards that are just being shown (or can't be played at
// this moment) open the zoom, so the game itself never changes.
import { useCallback, useEffect, useRef, useState } from "react";

type ZoomedCard = { src: string; label: string };

/** Card face pictures all live under /cards/ — this is how a click is recognised as "on a card". */
const CARD_IMAGE_PATH = "/cards/";

/**
 * Works out whether a click should open the zoom, and for which card.
 * @param target the element the person clicked
 * @returns the card's picture and spoken name, or null when the click was
 *   not on a card, or was on a card whose click already does something
 *   (a playable card, a link or an answer button).
 */
function cardFromClick(target: EventTarget | null): ZoomedCard | null {
  if (!(target instanceof HTMLImageElement)) return null;
  if (!target.getAttribute("src")?.includes(CARD_IMAGE_PATH)) return null;
  // Ignore clicks inside the zoom overlay itself.
  if (target.closest("[data-card-zoom-overlay]")) return null;

  const control = target.closest<HTMLElement>("button, a, [role='button']");
  // The card is inside something clickable that is active right now (e.g. a
  // playable card or a quiz answer): let that action happen instead.
  if (control && control.getAttribute("aria-disabled") !== "true" && !(control as HTMLButtonElement).disabled) return null;

  const label =
    target.alt ||
    target.closest("[aria-label]")?.getAttribute("aria-label") ||
    "Playing card";
  return { src: target.currentSrc || target.src, label };
}

/** The overlay that shows one card large. Closes on any click, the close button or Escape. */
export function CardZoom() {
  const [card, setCard] = useState<ZoomedCard | null>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const returnFocusTo = useRef<HTMLElement | null>(null);

  const close = useCallback(() => {
    setCard(null);
    // Put keyboard focus back where the person was before the zoom opened.
    returnFocusTo.current?.focus?.();
  }, []);

  // One listener for the whole app, rather than wiring every card component.
  useEffect(() => {
    function onClick(event: MouseEvent) {
      const zoomed = cardFromClick(event.target);
      if (!zoomed) return;
      returnFocusTo.current = document.activeElement as HTMLElement | null;
      setCard(zoomed);
    }
    // Capture phase: judge the card *before* the game reacts to the click.
    // Otherwise playing a card would first mark it unplayable and then the
    // same click would wrongly zoom it too.
    document.addEventListener("click", onClick, true);
    return () => document.removeEventListener("click", onClick, true);
  }, []);

  // While a card is zoomed: Escape closes it, and focus moves to the close button.
  useEffect(() => {
    if (!card) return;
    closeButton.current?.focus();
    function onKey(event: KeyboardEvent) {
      if (event.key === "Escape") close();
    }
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [card, close]);

  if (!card) return null;
  return (
    <div className="card-zoom" data-card-zoom-overlay role="dialog" aria-modal="true" aria-label={`${card.label}, enlarged`} onClick={close}>
      <figure className="card-zoom-figure">
        <img src={card.src} alt={card.label} draggable={false} />
        <figcaption className="card-zoom-caption">{card.label}</figcaption>
      </figure>
      <button ref={closeButton} type="button" className="card-zoom-close" aria-label="Close enlarged card" onClick={close}>
        ×
      </button>
    </div>
  );
}
