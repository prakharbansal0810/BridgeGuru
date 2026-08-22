/*
   Browser entry point for CalcDDtablePBN and SolveBoard lead analysis.

   Copyright 2020-2026 Adam Wildavsky
   Use of this source code is governed by the MIT license.
*/

#include <cstring>

#include <api/calc_dd_table.hpp>
#include <api/dds.h>
#include <api/PBN.h>
#include <api/solve_board.hpp>

#if defined(__EMSCRIPTEN__)
#include <emscripten.h>
#else
#define EMSCRIPTEN_KEEPALIVE
#endif

namespace {
// Cap browser TT heaps: two session contexts at Large defaults would be ~190MB.
auto web_solver_config() -> SolverConfig
{
  return SolverConfig{
      .tt_kind_ = TTKind::Small,
      .tt_mem_default_mb_ = THREADMEM_SMALL_DEF_MB,
      .tt_mem_maximum_mb_ = THREADMEM_SMALL_MAX_MB,
  };
}

// Separate contexts so CalcDDtable worker pools cannot disturb SolveBoard
// (and vice versa) when the UI auto-fills the table then analyzes leads.
auto web_table_context() -> SolverContext&
{
  static SolverContext ctx(web_solver_config());
  return ctx;
}

auto web_leads_context() -> SolverContext&
{
  static SolverContext ctx(web_solver_config());
  return ctx;
}

// Separate again from both of the above — dds_web_solve_board is called
// once per trick during a completed-deal replay (potentially all 13 in a
// row), a different access pattern from either the one-shot table fill or
// the single opening-lead click the other two contexts were sized for.
auto web_board_context() -> SolverContext&
{
  static SolverContext ctx(web_solver_config());
  return ctx;
}

// Caller buffer is out_leads[0] count plus at most 13 (suit,rank,score) triples.
constexpr int kMaxExpandedLeads = 13;

// Write one expanded lead at out_leads index `slot` (0-based among triples).
void write_lead_triple(
    int* out_leads, int slot, int suit, int rank, int score)
{
  out_leads[1 + 3 * slot] = suit;
  out_leads[1 + 3 * slot + 1] = rank;
  out_leads[1 + 3 * slot + 2] = score;
}

// True when Holding-encoded `equals` lists `rank` among lower equivalents.
// Encoding (dll-description / equals_to_string): equals stores sequence << 2,
// so rank r is present iff bit (r - 2) is set after >> 2.
auto equals_lists_rank(int equals_holding, int rank) -> bool
{
  if (rank < 2 || rank > 14) {
    return false;
  }
  const unsigned bits = static_cast<unsigned>(equals_holding) >> 2;
  return (bits & (1u << (rank - 2))) != 0;
}

// FutureTricks packs leads: each of fut.cards is the highest card of an
// equivalence group, with fut.equals[i] naming *lower* ranks that score the
// same (not a second copy of fut.rank[i]). Expand to one triple per physical
// card so the UI can badge every pip. Cap at 13 (one full hand on lead).
void write_expanded_leads(const FutureTricks& fut, int* out_leads)
{
  int n = 0;
  for (int i = 0; i < fut.cards && n < kMaxExpandedLeads; ++i) {
    const int suit = fut.suit[i];
    const int score = fut.score[i];
    const int representative = fut.rank[i];

    write_lead_triple(out_leads, n, suit, representative, score);
    ++n;

    // Only ranks strictly below the representative are valid equals.
    for (int rank = 2; rank < representative && n < kMaxExpandedLeads; ++rank) {
      if (!equals_lists_rank(fut.equals[i], rank)) {
        continue;
      }
      write_lead_triple(out_leads, n, suit, rank, score);
      ++n;
    }
  }
  out_leads[0] = n;
}
}  // namespace

#if !defined(__EMSCRIPTEN__)
// Native unit-test hook for Holding-encoded equals expansion.
extern "C" void dds_web_test_write_expanded_leads(
    const FutureTricks* fut, int* out_leads)
{
  if (fut == nullptr || out_leads == nullptr) {
    return;
  }
  write_expanded_leads(*fut, out_leads);
}

// which: 0 = table context, 1 = leads context, 2 = board context.
extern "C" void dds_web_test_context_tt_config(
    int which, int* kind_is_small, int* def_mb, int* max_mb)
{
  SolverContext& ctx = (which == 0)   ? web_table_context()
                        : (which == 1) ? web_leads_context()
                                       : web_board_context();
  const SolverConfig& cfg = ctx.config();
  if (kind_is_small != nullptr) {
    *kind_is_small = (cfg.tt_kind_ == TTKind::Small) ? 1 : 0;
  }
  if (def_mb != nullptr) {
    *def_mb = cfg.tt_mem_default_mb_;
  }
  if (max_mb != nullptr) {
    *max_mb = cfg.tt_mem_maximum_mb_;
  }
}
#endif

extern "C" {

// Fills out_table[20] with res_table[strain][hand] (strain 0..4 = S,H,D,C,N).
// Returns RETURN_NO_FAULT (1) on success, or a DDS error code.
EMSCRIPTEN_KEEPALIVE
auto dds_web_calc_table(const char* pbn, int* out_table) -> int
{
  if (pbn == nullptr || out_table == nullptr) {
    return RETURN_UNKNOWN_FAULT;
  }

  DdTableDealPBN deal{};
  const size_t pbn_len = std::strlen(pbn);
  if (pbn_len >= sizeof(deal.cards)) {
    return RETURN_PBN_FAULT;
  }
  std::memcpy(deal.cards, pbn, pbn_len + 1);

  SolverContext& ctx = web_table_context();
  ctx.reset_for_solve();   // recycle TT memory pool + search bookkeeping
                            // between deals; keeps the underlying allocation

  DdTableResults table{};
  const int res = calc_dd_table_pbn(ctx, deal, &table);
  if (res != RETURN_NO_FAULT) {
    return res;
  }

  int k = 0;
  for (int strain = 0; strain < DDS_STRAINS; ++strain) {
    for (int hand = 0; hand < DDS_HANDS; ++hand) {
      out_table[k++] = table.res_table[strain][hand];
    }
  }
  return RETURN_NO_FAULT;
}

// Solves all opening leads from `first` in `trump`.
// out_leads[0] = n; then n triples (suit, rank, score) with FutureTricks
// equals bitmasks expanded to one triple per physical card.
// suit 0..3 = S,H,D,C; rank 2..14; score = tricks for the side on lead.
// n is capped at 13. Caller must provide at least 1 + 13*3 ints.
EMSCRIPTEN_KEEPALIVE
auto dds_web_solve_leads(
    const char* pbn, int trump, int first, int* out_leads) -> int
{
  if (pbn == nullptr || out_leads == nullptr) {
    return RETURN_UNKNOWN_FAULT;
  }
  if (trump < 0 || trump > 4 || first < 0 || first > 3) {
    return RETURN_UNKNOWN_FAULT;
  }

  Deal dl{};
  dl.trump = trump;
  dl.first = first;
  dl.currentTrickSuit[0] = 0;
  dl.currentTrickSuit[1] = 0;
  dl.currentTrickSuit[2] = 0;
  dl.currentTrickRank[0] = 0;
  dl.currentTrickRank[1] = 0;
  dl.currentTrickRank[2] = 0;

  if (convert_from_pbn(pbn, dl.remainCards) != RETURN_NO_FAULT) {
    return RETURN_PBN_FAULT;
  }

  SolverContext& ctx = web_leads_context();
  ctx.reset_for_solve();

  FutureTricks fut{};
  const int res = solve_board(ctx, dl, /*target=*/-1, /*solutions=*/3,
                              /*mode=*/0, &fut);
  if (res != RETURN_NO_FAULT) {
    return res;
  }

  write_expanded_leads(fut, out_leads);
  return RETURN_NO_FAULT;
}

// Solves the best card(s) for whoever is on play right now, given 0-3
// cards already played in the current trick — dds_web_solve_leads always
// assumes an empty trick, so it can't answer "what's optimal at trick 7,
// two cards into it". `trick_len` (0-3) says how many of suit0/rank0,
// suit1/rank1, suit2/rank2 are real (in play order, index 0 = the card
// that led this trick); unused slots are ignored.
//
// Two easy-to-get-backwards conventions, verified empirically against the
// real solver rather than assumed from the header's doc comment (which
// reads ambiguously) — get either wrong and DDS either rejects the input
// (RETURN_CARD_COUNT) or silently ignores trick_len/suitN/rankN and
// answers a different, wrong question:
//   - `first` is the seat that LED the current trick, not whoever is on
//     play now — the solver rotates forward internally by trick_len to
//     work out who's actually on play. Pass the trick's real leader
//     (Trick.leader in this app's own types), never the "next to act"
//     seat.
//   - `pbn` must list each hand's cards still actually in hand — i.e. the
//     trick_len seats that have already played this trick are down by
//     however many cards they've each contributed, not their full
//     original holding re-listed. Passing the untrimmed full hands here
//     doesn't error; it just makes the solver quietly treat this as a
//     fresh opening lead and evaluate the wrong position.
// out_leads uses the same encoding as dds_web_solve_leads: out_leads[0] =
// n, then n (suit, rank, score) triples.
EMSCRIPTEN_KEEPALIVE
auto dds_web_solve_board(
    const char* pbn, int trump, int first, int trick_len,
    int suit0, int rank0, int suit1, int rank1, int suit2, int rank2,
    int* out_leads) -> int
{
  if (pbn == nullptr || out_leads == nullptr) {
    return RETURN_UNKNOWN_FAULT;
  }
  if (trump < 0 || trump > 4 || first < 0 || first > 3) {
    return RETURN_UNKNOWN_FAULT;
  }
  if (trick_len < 0 || trick_len > 3) {
    return RETURN_UNKNOWN_FAULT;
  }

  const int trick_suits[3] = {suit0, suit1, suit2};
  const int trick_ranks[3] = {rank0, rank1, rank2};

  Deal dl{};
  dl.trump = trump;
  dl.first = first;
  for (int i = 0; i < 3; ++i) {
    dl.currentTrickSuit[i] = (i < trick_len) ? trick_suits[i] : 0;
    dl.currentTrickRank[i] = (i < trick_len) ? trick_ranks[i] : 0;
  }

  if (convert_from_pbn(pbn, dl.remainCards) != RETURN_NO_FAULT) {
    return RETURN_PBN_FAULT;
  }

  SolverContext& ctx = web_board_context();
  ctx.reset_for_solve();

  FutureTricks fut{};
  const int res = solve_board(ctx, dl, /*target=*/-1, /*solutions=*/3,
                              /*mode=*/0, &fut);
  if (res != RETURN_NO_FAULT) {
    return res;
  }

  write_expanded_leads(fut, out_leads);
  return RETURN_NO_FAULT;
}

}  // extern "C"

#if !defined(__EMSCRIPTEN__) && !defined(DDS_WEB_WASM_NO_MAIN)
auto main() -> int
{
  return 0;
}
#endif
