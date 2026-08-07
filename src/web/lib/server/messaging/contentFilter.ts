import "server-only";

// In-platform messaging exists so two people can agree on a class/match
// location without meeting first — not so they can move the relationship
// (and the fees this business runs on) off BridgeGuru entirely. This is
// the automated half of that boundary: it catches the obvious contact-info
// and profanity patterns before a message is ever written to the DB. It is
// deliberately NOT presented as "fool proof" anywhere in the product — no
// regex catches a sufficiently determined, creative evasion (that's what
// the Report button + admin review queue are for). The goal here is to
// stop the 95% of ordinary cases without turning messaging into something
// nobody wants to use.

export interface ContentCheckResult {
  blocked: boolean;
  /** Human-readable reasons, deduped, for display in the "can't send that" UI. */
  violations: string[];
  /** `body` with every flagged span redacted — always safe to send as-is. */
  suggested: string;
}

interface Span {
  start: number;
  end: number;
  reason: "contact" | "external" | "profanity";
}

// --- Contact info -----------------------------------------------------

// Matches "john.doe@gmail.com" as well as spelled-out obfuscations like
// "john dot doe at gmail dot com" or "johndoe[at]gmail[dot]com" — treating
// " at "/" dot " as equivalents of "@"/"." is what catches the obfuscated
// forms; a plain canonical email regex alone would miss all of them.
const LOCAL = "[a-z0-9._%+-]+(?:\\s*(?:\\.|dot)\\s*[a-z0-9._%+-]+)*";
const AT = "\\s*(?:@|at|\\(at\\)|\\[at\\])\\s*";
const DOMSEG = "[a-z0-9-]+";
const DOT = "\\s*(?:\\.|dot|\\(dot\\)|\\[dot\\])\\s*";
const DOMAIN = `${DOMSEG}(?:${DOT}${DOMSEG})+`;
const EMAIL_RE = new RegExp(`\\b${LOCAL}${AT}${DOMAIN}\\b`, "gi");

// A run of 9+ digits (with optional +country code and spaces/dashes/dots
// between digits) — long enough to catch Indian 10-digit mobile numbers
// (with or without +91) without also flagging short numeric mentions like
// prices, session counts, or slash-separated dates (slashes aren't in the
// separator class, so "24/08/2026" is untouched).
const PHONE_RE = /\b(?:\+?\d{1,3}[-.\s]?)?(?:\d[-.\s]?){8,}\d\b/g;

// "nine eight seven six five four three two one zero" — six or more
// consecutive digit-words. "oh" is included as common slang for zero.
const DIGIT_WORDS = "zero|one|two|three|four|five|six|seven|eight|nine|oh";
const SPELLED_PHONE_RE = new RegExp(`\\b(?:(?:${DIGIT_WORDS})[\\s,-]+){5,}(?:${DIGIT_WORDS})\\b`, "gi");

// --- Routing to somewhere else ----------------------------------------

const EXTERNAL_KEYWORD_RE =
  /\b(whatsapp|whats app|telegram|instagram|insta|snapchat|facebook|\bfb\b|signal app|linkedin|twitter|discord|hangouts)\b/gi;
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi;
// "@handle" not preceded by a non-space char (so it doesn't also match
// inside an email address already caught by EMAIL_RE).
const HANDLE_RE = /(?<!\S)@[a-z0-9_]{3,}\b/gi;
const BARE_DOMAIN_RE = /\b[a-z0-9-]+\.(com|in|net|org|me|io|co)\b/gi;

// --- Profanity ----------------------------------------------------------

// Deliberately short and stem-based rather than exhaustive — this is a
// first line of defence, not the whole strategy (see the module comment).
// Includes common English profanity plus a few frequently-used Hinglish
// transliterations, since the seed cities/target market are India-first.
const PROFANITY_STEMS = [
  "fuck",
  "shit",
  "bitch",
  "asshole",
  "bastard",
  "dick",
  "cunt",
  "chutiya",
  "madarchod",
  "behenchod",
  "bhosdi",
  "randi",
  "harami",
  "kutta",
  "gandu",
];

const LEET_MAP: Record<string, string> = { "0": "o", "1": "i", "3": "e", "4": "a", "5": "s", "7": "t", "@": "a", "$": "s" };

function normalizeWord(raw: string): string {
  let s = raw.toLowerCase();
  s = s.replace(/[013457@$]/g, (ch) => LEET_MAP[ch] ?? ch);
  s = s.replace(/[^a-z]/g, ""); // drop remaining punctuation/leftover digits
  return s;
}

const WORD_RE = /[a-zA-Z0-9@$]+/g;

function findProfanitySpans(body: string): Span[] {
  const spans: Span[] = [];
  for (const m of body.matchAll(WORD_RE)) {
    const normalized = normalizeWord(m[0]);
    if (normalized.length < 3) continue;
    // Substring match, not exact-equal — catches common suffixed/inflected
    // forms ("chutiyapa", "harami's", "shittiest") without meaningfully
    // widening the false-positive surface, since every stem here is an
    // unusual-enough letter sequence not to show up inside ordinary
    // English or bridge vocabulary.
    if (PROFANITY_STEMS.some((stem) => normalized.includes(stem))) {
      spans.push({ start: m.index!, end: m.index! + m[0].length, reason: "profanity" });
    }
  }
  return spans;
}

function findRegexSpans(body: string, re: RegExp, reason: Span["reason"]): Span[] {
  return [...body.matchAll(re)].map((m) => ({ start: m.index!, end: m.index! + m[0].length, reason }));
}

/** Drops later spans that overlap an earlier (already-kept) one, after sorting by start. */
function dedupeOverlaps(spans: Span[]): Span[] {
  const sorted = [...spans].sort((a, b) => a.start - b.start);
  const kept: Span[] = [];
  for (const s of sorted) {
    if (kept.length === 0 || s.start >= kept[kept.length - 1].end) kept.push(s);
  }
  return kept;
}

const PLACEHOLDER: Record<Span["reason"], string> = {
  contact: "[contact info removed]",
  external: "[external link/handle removed]",
  profanity: "***",
};

const VIOLATION_LABEL: Record<Span["reason"], string> = {
  contact: "a phone number or email address",
  external: "a link or handle for contacting you outside BridgeGuru",
  profanity: "language that isn't allowed here",
};

export function checkMessageContent(body: string): ContentCheckResult {
  const spans = dedupeOverlaps([
    ...findRegexSpans(body, EMAIL_RE, "contact"),
    ...findRegexSpans(body, PHONE_RE, "contact"),
    ...findRegexSpans(body, SPELLED_PHONE_RE, "contact"),
    ...findRegexSpans(body, EXTERNAL_KEYWORD_RE, "external"),
    ...findRegexSpans(body, URL_RE, "external"),
    ...findRegexSpans(body, HANDLE_RE, "external"),
    ...findRegexSpans(body, BARE_DOMAIN_RE, "external"),
    ...findProfanitySpans(body),
  ]);

  if (spans.length === 0) return { blocked: false, violations: [], suggested: body };

  let cleaned = "";
  let cursor = 0;
  const reasons = new Set<string>();
  for (const span of spans) {
    cleaned += body.slice(cursor, span.start) + PLACEHOLDER[span.reason];
    reasons.add(VIOLATION_LABEL[span.reason]);
    cursor = span.end;
  }
  cleaned += body.slice(cursor);

  return { blocked: true, violations: [...reasons], suggested: cleaned };
}
