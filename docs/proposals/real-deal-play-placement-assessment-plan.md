# BridgeGuru — Real Deal-Play Placement Assessment (Superseded Proposal)

> **Status:** Superseded on 21 August 2026. This document records the earlier two-stage questionnaire-and-bidding proposal for design history only. The implemented MVP removes memorisable questionnaires entirely and starts with a dynamically constructed, rules-correct deal. The current source of truth is `docs/mvp/BridgeGuru_MVP_Product_Vision.md`, `docs/mvp/BridgeGuru_MVP_Technical_Specification.md`, and the implementation under `src/web/lib/server/bridge/` and `src/web/lib/server/learnerQuiz/`.

## Context

The learner placement quiz (`lib/server/learnerQuiz/`) currently gates beginner/improver/competitive purely on 12 rules-trivia MC questions (how many cards dealt, what "dummy" means, etc.), scored by flat ratio thresholds (≥0.75 = "competitive"). This doesn't discriminate skill at all above "knows the rules" — a rank beginner who read a pamphlet can score 12/12 and get labeled competitive, sitting them in classes with real tournament players. The user asked for a genuine fix, explicitly wanting a real interactive deal play-through rather than more trivia, and approved (via AskUserQuestion) the specific approach below over a full double-dummy solver. They then instructed me to proceed autonomously without further check-ins, resolving remaining open questions myself.

**Confirmed decisions (approved):**
1. Grading = constructed-deal + heuristic bots, not a double-dummy solver. Real rules-correct trick play, competent rule-based defenders, deals procedurally dealt but constrained to guarantee one genuine textbook decision point (a finesse) — graded deterministically by construction.
2. Short bidding-judgment round (3 curated snapshots, static content, no auction engine) + the interactive deal.
3. Two-stage: existing trivia stays as-is and still gates true beginners (<40% ratio); anyone clearing it (≥40%) proceeds to bidding + the deal, whose result decides improver vs. competitive — replacing the current crude ≥75%-trivia rule for the top two tiers.

**Open questions I'm resolving myself** (per "take your own recommended path"): 3NT-only for V1 (no trump contracts yet); distinct result-screen copy for "incorrect" vs "not_reached"; no history view (most-recent attempt only); no TTL/expiry on abandoned attempts (matches this app's no-background-jobs convention); the 3 bidding snapshots are authored below as standard, non-controversial textbook judgment calls.

---

## 1. Card/deal domain — `lib/server/bridge/types.ts` (new)

```ts
export type Suit = "S" | "H" | "D" | "C";
export type Rank = 2|3|4|5|6|7|8|9|10|11|12|13|14; // 11=J..14=A
export interface Card { suit: Suit; rank: Rank }
export type Seat = "N" | "E" | "S" | "W";
export const SEAT_ORDER: readonly Seat[] = ["N","E","S","W"];
export function nextSeat(s: Seat): Seat { ... }
export function cardKey(c: Card): string { return `${c.suit}${c.rank}`; }
export function formatCard(c: Card): string; // e.g. "♠A" — suit symbol + T/J/Q/K/A display
export const isRedSuit = (s: Suit) => s === "H" || s === "D";
export function makeDeck(): Card[]; // 52 unique cards

export interface Contract { level: 1|2|3|4|5|6|7; strain: Suit|"NT"; declarer: Seat }
export interface TrickCard { seat: Seat; card: Card }
export interface Trick { leader: Seat; cards: TrickCard[]; winner?: Seat }
export interface DecisionPoint { type: "finesse"; suit: Suit }
export interface Deal {
  hands: Record<Seat, Card[]>; // 13 each, 52 unique total
  contract: Contract; declarer: Seat; dummy: Seat; openingLeader: Seat;
  decisionPoint: DecisionPoint;
}
```

Card is plain `{suit, rank}` (readable JSON), matching this codebase's existing preference (slots/rates/holidays are all plain readable jsonb, not packed encodings).

## 2. Play engine — `lib/server/bridge/playEngine.ts` (new)

```ts
export interface PlayState {
  remainingHands: Record<Seat, Card[]>;
  tricks: Trick[]; currentTrick: TrickCard[]; turn: Seat;
}
export function initPlayState(deal: Deal): PlayState;
export function legalMoves(hand: Card[], currentTrick: TrickCard[]): Card[]; // must follow suit if held
export function trickWinner(cards: TrickCard[], trump: Suit|null): Seat; // highest of suit led, trump beats all
export class IllegalPlayError extends Error {}
export function applyPlay(state: PlayState, deal: Deal, seat: Seat, card: Card): void; // validates turn+legality, mutates state, advances turn/trick
export const isHandComplete = (state: PlayState) => state.tricks.length === 13;
```

`IllegalPlayError` → route catches and rethrows as `HttpError(400, ...)`, same shape as every other validation failure in this app.

## 3. Deal construction — `lib/server/bridge/dealBuilder.ts` + `decisionPoint.ts` (new)

**`buildPlacementDeal()`** — guarantees a real finesse position by construction, not rejection sampling of a full deal:
1. Pick `decisionSuit` uniformly at random.
2. South (declarer): A + Q + 1 low spot (rank 2-6) of `decisionSuit`.
3. North (dummy): 2 low spots (2-6), distinct from South's, of `decisionSuit`.
4. Remaining 8 cards of that suit (K + 7 spots): shuffle, deal **exactly 4 to East, 4 to West** — the fixed 4-4 split is what guarantees East always follows low when North leads toward the tenace (never void/forced to reveal the King), which is what makes the correct line unambiguous regardless of where the King actually sits.
5. Remaining 39 cards (3 full suits): shuffle, deal into fixed-size buckets so every hand reaches 13 (South needs 10 more, North 11, East 9, West 9).
6. Contract fixed: `{level: 3, strain: "NT", declarer: "S"}`, `dummy: "N"`, `openingLeader: "W"`.
7. Quality guard (not required for the finesse guarantee): if a defender holds a 6+ card suit topped by the Ace outside `decisionSuit` (can run off the top before declarer gets in), reshuffle step 5 only, retry up to 20x, then accept anyway with a logged warning.

**`evaluateDecisionPoint(deal, tricks): "pending"|"correct"|"incorrect"|"not_reached"`** — pure function, scans play so far:
- North leads low from the suit, East follows (always low, by construction), South's card that trick: Queen = `"correct"`, anything else (incl. the Ace) = `"incorrect"`.
- South leads the suit first (before North ever gets to) = `"incorrect"` (cashed the position instead of taking it).
- Suit never touched by declarer's side by hand's end = `"not_reached"`.

## 4. Defense bot — `lib/server/bridge/defenseBot.ts` (new)

```ts
export function chooseCard(seat: "E"|"W", deal: Deal, state: PlayState, lastPartnerLead: Suit|null): Card
```
- **Leading**: return partner's suit if known and held; else exclude `decisionPoint.suit` unless it's the only suit left (defenders never voluntarily open the finesse — keeps the user in control of when it's engaged); else lead 4th-highest of longest suit.
- **2nd to act**: cover an honor with an honor (one rank below, e.g. K over led Q) else follow low. (This is what makes East's response to North's lead deterministic — always "follow low" by default.)
- **3rd to act**: third-hand-high — cheapest card that still wins, else low.
- **4th to act**: cheapest winner if any legal card wins, else discard.
- **Discards**: keep length in declarer/dummy's known long suits; simple high-low count signal otherwise.

Not tournament-grade — just consistent and sensible, per the approved scope.

## 5. Prisma schema (edit `prisma/schema.prisma`)

```prisma
enum PlacementAssessmentStatus { bidding_pending deal_in_progress completed }

model PlacementAssessment {
  id     String @id @default(uuid())
  userId String
  user   User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  status PlacementAssessmentStatus @default(bidding_pending)

  triviaScore Int
  triviaTotal Int

  dealData Json // Deal shape (server-only — E/W hands never leave toPublicPlacementState())
  biddingSnapshotIds Json          // string[]
  biddingAnswers     Json?
  biddingScore       Int?
  biddingTotal       Int?

  playLog     Json    @default("[]") // Trick[] so far
  currentTurn String?                // Seat, null until bidding graded

  decisionPointStatus String?  // "pending"|"correct"|"incorrect"|"not_reached"
  declarerTricksWon   Int?
  resultLevel          String? // "improver"|"competitive"
  completedAt           DateTime?

  createdAt DateTime @default(now())
  updatedAt DateTime @updatedAt
  @@index([userId, status])
}
```
Add `placementAssessments PlacementAssessment[]` to `User`. `User.learnerLevel`/`learnerLevelAssessedAt` stay unchanged in shape — this new model is the underlying attempt record; on completion it writes those two fields, same relationship `submitQuiz` already had, just fed by a richer process. All 4 existing read sites (`identity/service.ts`, `booking/occurrences.ts`, `booking/bookingService.ts`, both dashboards) and `hostBookingService.ts`'s hardcoded `learnerLevel: null` for seekers are untouched.

Migration: `npx prisma migrate dev --name learner_placement_assessment` (dev DB) → `DATABASE_URL=".../bridgeguru_test..." npx prisma migrate deploy` (test DB) → restart `npm run dev` (stale Prisma Client cache).

## 6. Bidding snapshots — `lib/server/learnerQuiz/biddingSnapshots.ts` (new)

Same shape as `questions.ts` (`{id, hand: string, auction: string, options: string[], correctIndex}`), answer key stripped server-side before sending, exactly like `getQuizQuestions()`. Three standard, non-controversial textbook snapshots:

1. **Simple raise vs. new suit** — Hand `♠K974 ♥QJ2 ♦A85 ♣963`, auction "1♠ - Pass - ?", options `[Pass, 1NT, 2♠, 2♣]`, correct **2♠** (4-card support + 8 HCP is a textbook simple raise).
2. **Bid your own major vs. bid notrump** — Hand `♠82 ♥AQJ764 ♦K5 ♣Q83`, auction "1♦ - Pass - ?", options `[Pass, 1NT, 1♥, 2♦]`, correct **1♥** (always show a good 6-card major at the one level rather than a misdescribing 1NT or a passive raise).
3. **Takeout double vs. natural overcall** — Hand `♠AQ85 ♥93 ♦AJ72 ♣Q84`, auction "(Pass) - 1♥ (RHO opens) - ?", options `[Pass, Double, 1♠, 1NT]`, correct **Double** (opening values, support for the other three suits, no heart stopper for 1NT, only 4 spades — textbook takeout).

## 7. Service layer — `lib/server/learnerQuiz/placementService.ts` (new)

```ts
export async function resolveStage1(userId, score, total): Promise<Stage1Outcome>
export async function getPlacementState(userId): Promise<PublicPlacementState|null>
export async function submitBidding(userId, assessmentId, answers): Promise<PublicPlacementState>
export async function playCard(userId, assessmentId, hand: "declarer"|"dummy", card): Promise<PublicPlacementState>
```

- **`resolveStage1`**: `ratio<0.4` → unchanged beginner path (write `learnerLevel="beginner"`, delete any stray non-completed assessment, return `{level:"beginner", stage2:null}`). `ratio>=0.4` → check `placementDealLimiter`, delete any stray non-completed assessment (retake=fresh attempt, matching `submitQuiz`'s existing overwrite precedent), `buildPlacementDeal()`, create the row (`status: bidding_pending`), **do not touch `learnerLevel` yet**, return `{level:null, stage2:{assessmentId, biddingQuestions}}`.
- **`submitBidding`**: verify ownership + status; grade against the answer key server-side (never trust client-supplied correctness); build `PlayState`, apply West's opening lead via `chooseCard`, persist `playLog`/`currentTurn="N"`, `status="deal_in_progress"`; response now includes South's hand, dummy's hand, and the lead — never E/W's hands.
- **`playCard`**: verify ownership + status + it's actually the caller's turn (`hand==="declarer"` requires `state.turn==="S"`, `hand==="dummy"` requires `state.turn==="N"` — declarer plays dummy's cards, standard bridge rule); `applyPlay` (catch `IllegalPlayError`→400); run `evaluateDecisionPoint`, persist on first non-`"pending"` result; loop auto-playing E/W via `chooseCard` until back to the user's turn or hand complete; on completion compute `declarerTricksWon`, finalize `decisionPointStatus` (`"pending"`→`"not_reached"`), `resultLevel = decisionPointStatus==="correct" ? "competitive" : "improver"`, write `status="completed"` and — the actual denormalization — `prisma.user.update({learnerLevel: resultLevel, learnerLevelAssessedAt: now})`.
- **`toPublicPlacementState`**: the one function that ever turns a DB row into a response body — `bidding_pending` sends only `{status, assessmentId, biddingQuestions}`; `deal_in_progress`/`completed` send declarer+dummy hands and the public trick log, **East/West hands are never read out of `dealData` for the response** (same "never send the answer key" principle as trivia's `correctIndex` stripping). `completed` may additionally reveal E/W hands as a "see the whole deal" nicety.

Edit `lib/server/learnerQuiz/service.ts`: `submitQuiz` delegates the branch to `resolveStage1` after grading trivia as today (unchanged grading, unchanged unpersisted-stage-1-answers behavior).

## 8. Rate limiting (edit `lib/server/rateLimit.ts`)

```ts
export const placementDealLimiter = new RateLimiter(60*60*1000, 10); // 1hr/10, keyed by userId
```
Checked only in `resolveStage1`'s `ratio>=0.4` branch (the only place a deal is actually constructed).

## 9. API routes

- `app/api/learner-quiz/route.ts` (edit) — POST now returns `{score, total, level: "beginner"|null, stage2: {assessmentId, biddingQuestions}|null}`.
- `app/api/learner-quiz/deal/route.ts` (new) — `GET`, `requireRole(req,"learner")`, `getPlacementState`, 404 if null.
- `app/api/learner-quiz/bidding/route.ts` (new) — `POST {assessmentId, answers}` → `submitBidding`.
- `app/api/learner-quiz/play/route.ts` (new) — `POST {assessmentId, hand: "declarer"|"dummy", card: {suit, rank}}` → `playCard`.

All thin `withRoute` wrappers, inheriting existing `HttpError`/`ZodError` mapping.

## 10. Frontend

- `app/(shell)/learner-quiz/page.tsx` (edit) — on submit, `level==="beginner"` keeps today's immediate result panel; `stage2!==null` routes to `/learner-quiz/deal`.
- `app/(shell)/learner-quiz/deal/page.tsx` (new) — fetches `GET /learner-quiz/deal` on mount (redirect to `/learner-quiz` if 404); renders purely off `status`: `bidding_pending` → `.steps` + `.pick`-style option cards per snapshot, submit → `submitBidding`; `deal_in_progress` → the card table; `completed` → result panel (`.note`/`.badge` styling matching the existing quiz result screen) with **distinct copy per decision-point outcome**: `"correct"` → "You found the winning finesse", `"incorrect"` → "You had a finesse position and didn't take it", `"not_reached"` → "You didn't get the chance to try the key play this time" (all three map to improver/competitive per the existing rule, but read differently to the learner).
- `components/bridge/CardChip.tsx`, `Hand.tsx`, `TrickArea.tsx` (new) — plain CSS text chips (suit symbol + rank, red/black by `isRedSuit`), no images/canvas/drag-drop, matching this app's asset-light typographic design language. `Hand` grays out illegal-to-follow cards as a **non-authoritative UX hint only** (server re-validates every play regardless). One POST per click (`playCard`), full state re-render from the response — same GET/POST+setState idiom as every other screen.
- `lib/api/types.ts` / `lib/api/learnerQuiz.ts` (edit) — new types + `placementState`/`submitBidding`/`playCard` client methods.

## 11. Testing

- `tests/bridgeEngine.test.ts` (new, pure unit) — `legalMoves` (must-follow-suit), `trickWinner` (suit-led/trump/NT cases), `nextSeat` rotation, `buildPlacementDeal()` run ~200x asserting the guaranteed shape (13/hand, 52 unique, South A+Q+1, North 2 low, E/W 4-4 split), `evaluateDecisionPoint` fixtures for all 3 outcomes.
- `tests/placementDeal.test.ts` (new, integration via `tests/helpers/testRequest.ts`) — stage-1→stage-2 handoff (`learnerLevel` unchanged until stage 2 completes), bidding submit reveals correct hands only, a scripted-correct-line test and a scripted-wrong-line test asserting `decisionPointStatus`/`resultLevel` (reading `dealData` directly via `prisma` to know the exact holdings — same escape-hatch precedent as the existing suite importing `QUIZ_QUESTIONS` to script answers), anti-cheat assertion that E/W cards never appear in any response before `completed`, retake-supersedes-prior-attempt, rate-limit 429, auth/role gating on all 3 new routes.
- `tests/learnerQuiz.test.ts` (edit) — update the "perfect score → immediately competitive" assertions to "perfect score → `stage2` non-null, `learnerLevel` unchanged"; beginner-path and retake-overwrites cases stay as-is.
- No frontend component tests (this repo has zero React Testing Library usage — stays that way).

## Build order

1. `lib/server/bridge/{types,playEngine,dealBuilder,defenseBot,decisionPoint}.ts`
2. `tests/bridgeEngine.test.ts` — verify the engine standalone first
3. `lib/server/learnerQuiz/biddingSnapshots.ts`
4. `prisma/schema.prisma` edit → migrate dev → migrate deploy (test DB) → restart dev server
5. `lib/server/learnerQuiz/placementService.ts`, edit `service.ts`, edit `rateLimit.ts`
6. 4 route files (1 edit, 3 new)
7. `tests/placementDeal.test.ts` (new), `tests/learnerQuiz.test.ts` (edit)
8. `lib/api/types.ts`, `lib/api/learnerQuiz.ts` edits
9. Frontend: `components/bridge/*`, `app/(shell)/learner-quiz/page.tsx` edit, `app/(shell)/learner-quiz/deal/page.tsx` new
10. Full verification: `npx tsc --noEmit`, full test suite, `npm run lint`, `npm run build`, live browser walkthrough (play a full deal both ways — correct and incorrect line — via direct DB token extraction the way this session has done for every prior feature), commit.

## Verification

Run the full existing test suite plus the two new files (expect all green, including the pre-existing 207 tests unaffected outside `learnerQuiz.test.ts`'s intentional updates). Then a live browser pass: sign up a learner, answer trivia to qualify (≥40%), answer the 3 bidding snapshots, play through the deal twice in two fresh attempts — once taking the correct finesse line, once cashing the suit wrong — confirming `resultLevel` lands on `"competitive"` and `"improver"` respectively, and that the result screen's copy matches the decision-point outcome. Confirm East/West's hands never appear in any network response before the deal completes (spot-check via the browser's network tab or a direct `curl`).
