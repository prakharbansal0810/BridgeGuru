import "server-only";

// The shared system card: a fixed catalogue of the agreements a real
// partnership needs to have made. Each partner records their own answer; the
// app flags where they think they agree but don't.

export interface Agreement {
  key: string;
  topic: string;
  question: string;
  options: string[];
}

export const SYSTEM_CARD: readonly Agreement[] = [
  { key: "nt_range", topic: "1NT opening", question: "A 1NT opening shows…", options: ["12–14", "15–17", "14–16", "Strong: 16–18"] },
  { key: "major_length", topic: "Suit openings", question: "1♥ / 1♠ promises…", options: ["5+ cards always", "5+ (4 allowed in 3rd/4th seat)", "4+ cards"] },
  { key: "minor_length", topic: "Suit openings", question: "With 4-4 in the minors you open…", options: ["1♦", "1♣", "1♣ (1♦ only with 5)"] },
  { key: "twoc_opening", topic: "Big hands", question: "A 2♣ opening is…", options: ["Strong, artificial, forcing to game", "Strong, artificial, forcing to 2NT/3-suit", "Strong and natural"] },
  { key: "weak_twos", topic: "Opening 2-bids", question: "2♦ / 2♥ / 2♠ openings are…", options: ["Weak (6-card, ~5–10)", "Strong (Acol)", "2♦ Multi, 2♥/2♠ weak"] },
  { key: "stayman", topic: "Over our 1NT", question: "2♣ over 1NT is…", options: ["Stayman, non-forcing", "Stayman, forcing to 2NT", "Not played"] },
  { key: "transfers", topic: "Over our 1NT", question: "2♦ / 2♥ over 1NT are…", options: ["Jacoby transfers", "Natural", "Transfers, plus 2♠ = minor relay"] },
  { key: "one_nt_response", topic: "Responding to a major", question: "1NT response to 1♥ / 1♠ is…", options: ["Forcing one round", "Semi-forcing", "Natural, non-forcing"] },
  { key: "jump_shift", topic: "Responding", question: "A jump shift by responder (e.g. 1♦–2♠) is…", options: ["Strong", "Weak", "Invitational / fit-showing"] },
  { key: "drury", topic: "Passed-hand bidding", question: "2♣ by a passed hand over partner's 1♥ / 1♠ is…", options: ["Drury (3-card raise + values)", "Natural", "Not played"] },
  { key: "neg_double", topic: "Competition", question: "Negative doubles apply through…", options: ["2♠", "3♠", "4♥"] },
  { key: "blackwood", topic: "Slam bidding", question: "4NT (ace/key-card ask) is…", options: ["RKC 1430", "RKC 3041", "Standard Blackwood (aces)"] },
  { key: "signals_primary", topic: "Defensive signals", question: "Your primary signal on partner's lead is…", options: ["Attitude, standard (high = like)", "Attitude, upside-down", "Count first"] },
  { key: "signals_count", topic: "Defensive signals", question: "Count signals are…", options: ["Standard (high–low = even)", "Upside-down", "Given only when clearly useful"] },
  { key: "leads_small", topic: "Opening leads", question: "From three or more small cards you lead…", options: ["Top of nothing", "Second highest (MUD)", "Lowest (third/fifth best)"] },
  { key: "leads_honour", topic: "Opening leads", question: "From an honour sequence you lead…", options: ["Top of the sequence", "Top of an interior sequence too (e.g. ♠KJT)", "Fourth best regardless"] },
];

export const systemCardByKey = (key: string): Agreement | undefined => SYSTEM_CARD.find((a) => a.key === key);
