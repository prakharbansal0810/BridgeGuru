// Shared, client-safe card-notation helpers. The instructor tools let a
// teacher type cards as a suit glyph + rank ("♠K", "♥10"); this module is
// the single place that parses and normalises that notation so the
// animation studio, the card palette and the deal builder all agree.

export type CardSuit = "S" | "H" | "D" | "C";

export const SUIT_GLYPH: Record<CardSuit, string> = { S: "♠", H: "♥", D: "♦", C: "♣" };
/** House display order — alternating colour so no two same-colour suits sit adjacent. */
export const SUIT_ORDER: readonly CardSuit[] = ["S", "H", "C", "D"];
export const RED_SUITS: ReadonlySet<CardSuit> = new Set<CardSuit>(["H", "D"]);

/** Rank labels high to low. The ten is written "10", never "T". */
export const RANK_LABELS: readonly string[] = ["A", "K", "Q", "J", "10", "9", "8", "7", "6", "5", "4", "3", "2"];

const GLYPH_TO_SUIT: Record<string, CardSuit> = { "♠": "S", "♥": "H", "♦": "D", "♣": "C" };
const LETTER_TO_SUIT: Record<string, CardSuit> = { S: "S", H: "H", D: "D", C: "C" };
const RANK_TO_VALUE: Record<string, number> = {
  A: 14, K: 13, Q: 12, J: 11, T: 10, "10": 10, "9": 9, "8": 8, "7": 7, "6": 6, "5": 5, "4": 4, "3": 3, "2": 2,
};
const VALUE_TO_LABEL: Record<number, string> = {
  14: "A", 13: "K", 12: "Q", 11: "J", 10: "10", 9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2",
};

export interface ParsedCard { suit: CardSuit; value: number }

/** The canonical written form of a card, e.g. {suit:"S",value:13} -> "♠K". */
export function cardToken(suit: CardSuit, value: number): string {
  return `${SUIT_GLYPH[suit]}${VALUE_TO_LABEL[value]}`;
}

/**
 * Parse one loosely-typed card into {suit, value}, or null if it isn't a
 * card at all. Accepts the suit as a glyph or a letter, on either side of
 * the rank, with or without a space: "♥K", "hk", "K♥", "10 s", "S10".
 */
export function parseCardLoose(raw: string): ParsedCard | null {
  const s = raw.trim().toUpperCase().replace(/\s+/g, "");
  if (!s) return null;
  const suitChar = [...s].find((ch) => GLYPH_TO_SUIT[ch] || LETTER_TO_SUIT[ch]);
  if (!suitChar) return null;
  const suit = GLYPH_TO_SUIT[suitChar] ?? LETTER_TO_SUIT[suitChar];
  const rankToken = s.replace(/[♠♥♦♣SHDC]/g, "");
  if (!rankToken) return null;
  const value = RANK_TO_VALUE[rankToken];
  if (!value) return null;
  return { suit, value };
}

/** Loosely-typed card -> canonical "♠K"; returns null if it isn't a card. */
export function normalizeCardToken(raw: string): string | null {
  const parsed = parseCardLoose(raw);
  return parsed ? cardToken(parsed.suit, parsed.value) : null;
}

/**
 * Normalise a multi-line "visual items" block: any line that reads as a
 * card is rewritten to canonical glyph form; every other line (a phrase,
 * a bid, a running total) is left exactly as typed.
 */
export function normalizeVisualItems(text: string): string {
  return text
    .split("\n")
    .map((line) => normalizeCardToken(line) ?? line)
    .join("\n");
}

/** Strict parse of a canonical token for engine use. */
export function tokenToCard(token: string): ParsedCard | null {
  return parseCardLoose(token);
}

/** Every card of a suit, high to low, as canonical tokens. */
export function suitTokens(suit: CardSuit): string[] {
  return RANK_LABELS.map((label) => `${SUIT_GLYPH[suit]}${label}`);
}

/** A full 52-card deck as canonical tokens (spades A→2, then hearts, …). */
export function fullDeckTokens(): string[] {
  return SUIT_ORDER.flatMap((suit) => suitTokens(suit));
}

/** Sort key so a hand shows ♠ then ♥ ♦ ♣, each high to low. */
export function tokenSortKey(token: string): number {
  const card = parseCardLoose(token);
  if (!card) return Number.MAX_SAFE_INTEGER;
  return SUIT_ORDER.indexOf(card.suit) * 100 + (14 - card.value);
}
