import "server-only";
// Thin TypeScript wrapper around the vendored DDS WASM build (see
// ./dds/README.md for provenance/license/rebuild instructions) — converts
// this app's own Card/Seat/Deal types to what the solver expects (PBN
// hand strings, DDS's own 0-3 suit/seat numbering) and back, and hides
// the Emscripten module lifecycle (loaded once, reused across calls)
// behind a single async function.
//
// Genuinely CPU-heavy: an early-trick solve (most of the deal still to
// play) can take real time, unlike the cheap, already-instant rest of
// this app's request handling. Every caller of solveBoard() should
// expect this and design accordingly (background/cached analysis, not
// something run inline on a hot path) — see analysis.ts.
import vm from "node:vm";
import { createRequire } from "node:module";
import { DDS_WASM_BASE64 } from "./dds/wasmBinary";
import { DDS_WASM_JS_SOURCE } from "./dds/wasmGlueSource";
import type { Card, Rank, Seat, Suit } from "./types";
import { SEATS, SUITS } from "./types";

/**
 * Compiles the vendored Emscripten glue module from its embedded source
 * (see wasmGlueSource.ts's own comment) instead of require()-ing it from
 * a file — a plain require("./dds_web_wasm.js") resolves to a path
 * Turbopack's dev server cannot actually find at request time
 * (MODULE_NOT_FOUND) even though the file is really there on disk;
 * confirmed to only be a Turbopack-specific gap, not a real path bug —
 * Vitest's own bundler resolves the same require() without complaint.
 * vm.compileFunction is Node's own public, documented API for exactly
 * this "run CommonJS source I already have in memory" case. Uses
 * createRequire(import.meta.url) rather than an ambient `require` —
 * whether a bare `require`/`__dirname` even exist in scope here depends
 * on how this file itself gets compiled (ESM vs CJS output), exactly the
 * kind of assumption that just broke once already; createRequire is the
 * portable, always-correct way to get a working require() from an ESM
 * module.
 */
function loadCreateDdsModule(): (opts: { wasmBinary: Buffer }) => Promise<DdsModule> {
  const nodeRequire = createRequire(import.meta.url);
  const wrapper = vm.compileFunction(
    DDS_WASM_JS_SOURCE,
    ["module", "exports", "require", "__dirname", "__filename"],
    { filename: "dds_web_wasm.js" }
  );
  const mod: { exports: Record<string, unknown> } = { exports: {} };
  wrapper(mod, mod.exports, nodeRequire, ".", "dds_web_wasm.js");
  const factory = (mod.exports as { default?: unknown }).default ?? mod.exports;
  return factory as (opts: { wasmBinary: Buffer }) => Promise<DdsModule>;
}

// DDS's own numbering — verified empirically against the real solver (see
// vendor-source/dds_web_wasm.cpp's comment on dds_web_solve_board): suits
// 0-3 = S,H,D,C; seats 0-3 = N,E,S,W (the same order this app's own SEATS
// array already uses, so seat conversion is just an index lookup); trump
// 0-3 = S,H,D,C, 4 = notrump.
const DDS_SUIT_ORDER: readonly Suit[] = ["S", "H", "D", "C"];
const DDS_NOTRUMP = 4;
const PBN_RANK_CHARS: Record<Rank, string> = { 14: "A", 13: "K", 12: "Q", 11: "J", 10: "T", 9: "9", 8: "8", 7: "7", 6: "6", 5: "5", 4: "4", 3: "3", 2: "2" };

function suitToDds(suit: Suit): number { return DDS_SUIT_ORDER.indexOf(suit); }
function suitFromDds(n: number): Suit { return DDS_SUIT_ORDER[n]; }
function seatToDds(seat: Seat): number { return SEATS.indexOf(seat); }
function trumpToDds(strain: Suit | "NT"): number { return strain === "NT" ? DDS_NOTRUMP : suitToDds(strain); }

/** One hand's cards as a PBN suit-string group, e.g. spades A,K,4 -> "AK4" (DDS wants ranks high-to-low, though it doesn't actually enforce order — sorted for readability in error dumps). */
function pbnSuitGroup(cards: Card[], suit: Suit): string {
  return cards.filter((c) => c.suit === suit).sort((a, b) => b.rank - a.rank).map((c) => PBN_RANK_CHARS[c.rank]).join("");
}

/**
 * Builds the PBN string solve_board expects: each hand's cards *still
 * actually in hand* (not the original 13 — see the vendored wrapper's own
 * comment on why passing untrimmed hands silently answers the wrong
 * question), in N/E/S/W order, always starting with the "N:" compass tag
 * this deck's convert_from_pbn implementation expects regardless of who's
 * actually on lead.
 */
export function handsToPbn(hands: Record<Seat, Card[]>): string {
  const groups = SEATS.map((seat) => SUITS.map((suit) => pbnSuitGroup(hands[seat], suit)).join("."));
  return `N:${groups.join(" ")}`;
}

export interface SolveCandidate { card: Card; /** Tricks the side on play can still take from this position onward, playing this card. */ tricksRemaining: number }

interface DdsModule {
  _malloc(bytes: number): number;
  _free(ptr: number): void;
  getValue(ptr: number, type: string): number;
  ccall(name: string, ret: string, argTypes: string[], args: unknown[]): number;
}

let modulePromise: Promise<DdsModule> | null = null;
function loadModule(): Promise<DdsModule> {
  if (!modulePromise) {
    modulePromise = loadCreateDdsModule()({ wasmBinary: Buffer.from(DDS_WASM_BASE64, "base64") });
  }
  return modulePromise;
}

const MAX_CANDIDATES = 13;
const OUT_INTS = 1 + MAX_CANDIDATES * 3;

/**
 * Solves the best card(s) for whoever is on play, at any point in a
 * trick — including mid-trick, which real declarer-play commentary needs
 * (dds_web_solve_leads, the wrapper's other export, only ever sees an
 * empty trick). `trickSoFar` is the cards already played in the *current*
 * trick, in play order (may be empty for a fresh trick, up to 3 long for
 * a trick already in progress) — NOT including whatever the caller is
 * about to evaluate playing next.
 *
 * `hands` must already reflect cards still actually in hand (trickSoFar's
 * cards removed from whichever seats played them) — see handsToPbn.
 */
export async function solveBoard(
  hands: Record<Seat, Card[]>,
  strain: Suit | "NT",
  leader: Seat,
  trickSoFar: { seat: Seat; card: Card }[]
): Promise<SolveCandidate[]> {
  if (trickSoFar.length > 3) throw new Error("solveBoard: a trick can have at most 3 cards already played before the 4th is the one being evaluated");

  const mod = await loadModule();
  const pbn = handsToPbn(hands);
  const outPtr = mod._malloc(OUT_INTS * 4);
  try {
    const args: number[] = [trumpToDds(strain), seatToDds(leader), trickSoFar.length];
    for (let i = 0; i < 3; i++) {
      const play = trickSoFar[i];
      args.push(play ? suitToDds(play.card.suit) : 0, play ? play.card.rank : 0);
    }
    const rc = mod.ccall(
      "dds_web_solve_board", "number",
      ["string", "number", "number", "number", "number", "number", "number", "number", "number", "number", "number"],
      [pbn, ...args, outPtr]
    );
    if (rc !== 1) throw new Error(`DDS solve_board failed (code ${rc}) for "${pbn}"`);

    const n = mod.getValue(outPtr, "i32");
    const out: SolveCandidate[] = [];
    for (let i = 0; i < n; i++) {
      const suit = mod.getValue(outPtr + (1 + 3 * i) * 4, "i32");
      const rank = mod.getValue(outPtr + (1 + 3 * i + 1) * 4, "i32");
      const score = mod.getValue(outPtr + (1 + 3 * i + 2) * 4, "i32");
      out.push({ card: { suit: suitFromDds(suit), rank: rank as Rank }, tricksRemaining: score });
    }
    return out;
  } finally {
    mod._free(outPtr);
  }
}
