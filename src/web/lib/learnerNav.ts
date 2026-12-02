// The learner's whole app in two rooms. Home shows Play and Learn; each room
// lists its features as cards; every feature then opens as a full page.
// Keep titles to a word or two and the line under each to a short phrase.

export type Suit = "S" | "H" | "D" | "C";

export interface HubTile {
  href: string;
  title: string;
  line: string;
  suit: Suit;
}

export interface Hub {
  key: "play" | "learn";
  href: string;
  title: string;
  line: string;
  suit: Suit;
  /** Cards shown fanned on the room's lead tile. */
  fan: string[];
  lead: HubTile;
  tiles: HubTile[];
  /** Paths (and everything under them) that belong to this room. */
  owns: string[];
}

export const PLAY: Hub = {
  key: "play",
  href: "/play",
  title: "Play",
  line: "Deals and drills",
  suit: "S",
  fan: ["AS", "10H", "7D", "4C"],
  lead: { href: "/daily", title: "Deal of the day", line: "One deal for everyone", suit: "S" },
  tiles: [
    { href: "/today", title: "Today", line: "Your daily three", suit: "D" },
    { href: "/bidding-practice", title: "Bidding", line: "Make the call", suit: "H" },
    { href: "/defence", title: "Defence", line: "Beat the contract", suit: "C" },
    { href: "/counting", title: "Counting", line: "Know what is left", suit: "D" },
    { href: "/rush", title: "Speed drill", line: "Fast decisions", suit: "S" },
    { href: "/analyse", title: "Analyse a deal", line: "Find the slip", suit: "H" },
    { href: "/partnership", title: "My partnership", line: "Play as a pair", suit: "C" },
    { href: "/find-partner", title: "Find a partner", line: "Meet a pair", suit: "D" },
  ],
  owns: ["/daily", "/bidding-practice", "/defence", "/counting", "/rush", "/analyse", "/partnership", "/find-partner", "/practice", "/puzzle"],
};

export const LEARN: Hub = {
  key: "learn",
  href: "/learn",
  title: "Learn",
  line: "Lessons and coaching",
  suit: "H",
  fan: ["2C", "3D", "4H", "5S"],
  lead: { href: "/foundations", title: "Foundations", line: "Start from the beginning", suit: "H" },
  tiles: [
    { href: "/learner-quiz", title: "Find my level", line: "A short check", suit: "S" },
    { href: "/review", title: "Daily review", line: "Keep it fresh", suit: "D" },
    { href: "/improve", title: "Weak spots", line: "Fix what leaks", suit: "C" },
    { href: "/my-lessons", title: "My lessons", line: "From your coach", suit: "H" },
    { href: "/learner-dashboard", title: "My classes", line: "Bookings and notes", suit: "S" },
    { href: "/find-instructor", title: "Find a coach", line: "Book a class", suit: "D" },
  ],
  owns: ["/foundations", "/review", "/learner-quiz", "/improve", "/my-lessons", "/learner-dashboard", "/find-instructor", "/class-notes", "/curriculum"],
};

export const HUBS: readonly Hub[] = [PLAY, LEARN];

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The room a path belongs to, or null for Home, Today, Progress and the like. */
export function hubFor(pathname: string): Hub | null {
  return HUBS.find((hub) => hub.owns.some((base) => under(pathname, base))) ?? null;
}

/** Pages drawn on the green table: Home and the two rooms. */
export function isTablePage(pathname: string): boolean {
  return pathname === "/home" || pathname === "/play" || pathname === "/learn";
}
