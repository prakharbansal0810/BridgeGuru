import { Fragment } from "react";

/**
 * Renders a string with the ♥ and ♦ glyphs coloured red to match the card
 * artwork, so suit symbols read correctly inside body copy. ♠ and ♣ keep the
 * surrounding text colour, which is already right in both themes.
 */
export function Suited({ children }: { children: string }) {
  return (
    <>
      {children.split(/([♥♦])/).map((part, i) =>
        part === "♥" || part === "♦"
          ? <span key={i} className="red-suit">{part}</span>
          : <Fragment key={i}>{part}</Fragment>,
      )}
    </>
  );
}
