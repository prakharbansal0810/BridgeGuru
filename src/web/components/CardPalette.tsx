"use client";

import { RANK_LABELS, RED_SUITS, SUIT_GLYPH, SUIT_ORDER, cardToken, type CardSuit } from "@/lib/cardText";

const RANK_VALUE: Record<string, number> = { A: 14, K: 13, Q: 12, J: 11, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2 };

/**
 * A 4×13 grid of card buttons. Clicking one calls `onPick` with the
 * canonical token ("♠K"). Tokens in `disabled` are dimmed and inert —
 * used by the deal builder to grey out cards already dealt.
 */
export function CardPalette({
  onPick,
  disabled,
  label = "Insert a card",
}: {
  onPick: (token: string) => void;
  disabled?: ReadonlySet<string>;
  label?: string;
}) {
  return (
    <div className="card-palette" role="group" aria-label={label}>
      {SUIT_ORDER.map((suit: CardSuit) => (
        <div className="card-palette-row" key={suit}>
          <span className={`card-palette-suit${RED_SUITS.has(suit) ? " red" : ""}`} aria-hidden>
            {SUIT_GLYPH[suit]}
          </span>
          {RANK_LABELS.map((rank) => {
            const token = cardToken(suit, RANK_VALUE[rank]);
            const isDisabled = disabled?.has(token) ?? false;
            return (
              <button
                key={rank}
                type="button"
                className={`card-palette-btn${RED_SUITS.has(suit) ? " red" : ""}`}
                disabled={isDisabled}
                aria-label={`${SUIT_GLYPH[suit]}${rank}`}
                onClick={() => onPick(token)}
              >
                {rank}
              </button>
            );
          })}
        </div>
      ))}
    </div>
  );
}
