import type { AuctionCall, AuctionEntry, AuctionState } from "../bridge/auction";
import type { Seat, Suit } from "../bridge/types";

export const PILOT_BIDDING_SYSTEM = {
  id: "bridgeguru-pilot-natural",
  versionId: "bridgeguru-pilot-natural-v1",
  name: "BridgeGuru Pilot Natural",
  summary: "A beginner pilot baseline using natural calls, five-card majors, a 15–17 1NT opening and simple raises.",
  disclaimer: "This is one reviewed learning system, not a universal claim about the only correct call. Your instructor may teach an alternative agreement.",
} as const;

export type HandHolding = Record<Suit, string>;
export interface ReviewedBiddingItem {
  id: string; versionId: string; explanationVersionId: string; conceptVersionId: string;
  title: string; level: "beginner" | "improver"; tags: string[];
  learnerSeat: Seat; hand: HandHolding; auction: AuctionState; prompt: string;
  preferredCall: AuctionCall; acceptableCalls: AuctionCall[];
  explanation: string; misconception: string;
}

const P: AuctionCall = { type: "pass" };
const bid = (level: 1|2|3|4|5|6|7, strain: "C"|"D"|"H"|"S"|"NT"): AuctionCall => ({ type: "bid", level, strain });
const entries = (...values: Array<[Seat, AuctionCall]>): AuctionEntry[] => values.map(([seat, call]) => ({ seat, call }));
const auction = (dealer: Seat, calls: AuctionEntry[] = []): AuctionState => ({ dealer, vulnerability: "none", calls });

export const REVIEWED_BIDDING_ITEMS: readonly ReviewedBiddingItem[] = [
  {id:"open-five-card-major",versionId:"open-five-card-major-v1",explanationVersionId:"open-five-card-major-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Open a five-card major",level:"beginner",tags:["opening","major","evaluation"],learnerSeat:"S",hand:{S:"AKJ74",H:"Q83",D:"K72",C:"94"},auction:auction("S"),prompt:"You are dealer. What is your opening call?",preferredCall:bid(1,"S"),acceptableCalls:[],explanation:"With opening strength and five spades, Pilot Natural starts by showing the five-card major with 1♠.",misconception:"Do not open 1NT merely because the hand contains values in several suits; this hand has a five-card major."},
  {id:"pass-below-opening",versionId:"pass-below-opening-v1",explanationVersionId:"pass-below-opening-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Pass below opening strength",level:"beginner",tags:["opening","pass","evaluation"],learnerSeat:"S",hand:{S:"Q874",H:"J83",D:"K72",C:"964"},auction:auction("S"),prompt:"You are dealer. What is your opening call?",preferredCall:P,acceptableCalls:[],explanation:"This balanced eight-count is below the pilot system's normal opening range, so Pass is the descriptive action.",misconception:"Having cards in every suit does not by itself make a hand strong enough to open."},
  {id:"raise-major-fit",versionId:"raise-major-fit-v1",explanationVersionId:"raise-major-fit-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Raise partner with a fit",level:"beginner",tags:["response","fit","raise"],learnerSeat:"S",hand:{S:"Q964",H:"83",D:"K742",C:"J95"},auction:auction("N",entries(["N",bid(1,"S")],["E",P])),prompt:"Partner opened 1♠ and East passed. What is your call?",preferredCall:bid(2,"S"),acceptableCalls:[],explanation:"Four-card support gives the partnership at least a nine-card spade fit. With modest values, make the simple raise to 2♠.",misconception:"A new suit is not automatically more informative than directly supporting partner's major."},
  {id:"respond-new-major",versionId:"respond-new-major-v1",explanationVersionId:"respond-new-major-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Show a four-card major",level:"improver",tags:["response","major","new-suit"],learnerSeat:"S",hand:{S:"KJ84",H:"74",D:"Q83",C:"T962"},auction:auction("N",entries(["N",bid(1,"D")],["E",P])),prompt:"Partner opened 1♦ and East passed. What is your call?",preferredCall:bid(1,"S"),acceptableCalls:[],explanation:"With enough values to respond and four spades, bid 1♠ to describe the major while staying at the one level.",misconception:"Do not raise diamonds merely because partner opened them when a four-card major can be shown naturally."},
  {id:"one-notrump-opening",versionId:"one-notrump-opening-v1",explanationVersionId:"one-notrump-opening-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Recognise a 1NT opening",level:"improver",tags:["opening","notrump","balanced"],learnerSeat:"S",hand:{S:"AQ4",H:"KJ8",D:"Q742",C:"K95"},auction:auction("S"),prompt:"You are dealer. What is your opening call?",preferredCall:bid(1,"NT"),acceptableCalls:[],explanation:"The hand is balanced with 15 high-card points and no five-card major, matching the pilot 15–17 1NT range.",misconception:"Opening a minor first hides the useful strength-and-shape description available through 1NT."},
  {id:"respond-one-notrump",versionId:"respond-one-notrump-v1",explanationVersionId:"respond-one-notrump-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Respond without a major-suit fit",level:"beginner",tags:["response","notrump","no-fit"],learnerSeat:"S",hand:{S:"84",H:"Q73",D:"KJ84",C:"T963"},auction:auction("N",entries(["N",bid(1,"S")],["E",P])),prompt:"Partner opened 1♠ and East passed. What is your call?",preferredCall:bid(1,"NT"),acceptableCalls:[],explanation:"With responding values but no spade fit and no suitable one-level new suit, 1NT is the simple natural response in the pilot system.",misconception:"Responder should not invent three-card spade support merely to keep the auction in a suit."},
  {id:"notrump-game",versionId:"notrump-game-v1",explanationVersionId:"notrump-game-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Raise 1NT to game",level:"improver",tags:["response","notrump","game"],learnerSeat:"S",hand:{S:"KJ4",H:"Q83",D:"A742",C:"J95"},auction:auction("N",entries(["N",bid(1,"NT")],["E",P])),prompt:"Partner opened a 15–17 1NT and East passed. What is your call?",preferredCall:bid(3,"NT"),acceptableCalls:[],explanation:"With ten high-card points opposite at least 15, the partnership has the usual combined strength for game. Bid 3NT.",misconception:"2NT would invite with a weaker hand; this hand has enough to accept game immediately."},
  {id:"major-game-raise",versionId:"major-game-raise-v1",explanationVersionId:"major-game-raise-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Raise a major to game",level:"improver",tags:["response","fit","game"],learnerSeat:"S",hand:{S:"83",H:"KQ94",D:"A72",C:"QJ95"},auction:auction("N",entries(["N",bid(1,"H")],["E",P])),prompt:"Partner opened 1♥ and East passed. What is your call?",preferredCall:bid(4,"H"),acceptableCalls:[],explanation:"Four-card heart support and game-going values establish the fit and level. The practical pilot action is 4♥.",misconception:"Point count is not the only asset: the known trump fit makes the hand more valuable."},
  {id:"open-longer-minor",versionId:"open-longer-minor-v1",explanationVersionId:"open-longer-minor-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Open the longer minor",level:"beginner",tags:["opening","minor","shape"],learnerSeat:"S",hand:{S:"K83",H:"A74",D:"KQ842",C:"J9"},auction:auction("S"),prompt:"You are dealer. What is your opening call?",preferredCall:bid(1,"D"),acceptableCalls:[],explanation:"With opening strength, no five-card major and five diamonds, open the longer minor with 1♦.",misconception:"The suit-ranking ladder does not mean clubs must always be opened before diamonds."},
  {id:"balanced-rebid-game",versionId:"balanced-rebid-game-v1",explanationVersionId:"balanced-rebid-game-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Accept a notrump invitation",level:"improver",tags:["rebid","notrump","game"],learnerSeat:"S",hand:{S:"AQ4",H:"KJ8",D:"Q742",C:"K95"},auction:auction("S",entries(["S",bid(1,"NT")],["W",P],["N",bid(2,"NT")],["E",P])),prompt:"Partner invited with 2NT. What is your call?",preferredCall:bid(3,"NT"),acceptableCalls:[],explanation:"This hand is within the 1NT range and has useful controls. Accept partner's invitation by bidding 3NT.",misconception:"Passing every invitation with a minimum-style hand ignores the quality and location of the actual values."},
  {id:"prefer-major-fit",versionId:"prefer-major-fit-v1",explanationVersionId:"prefer-major-fit-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Prefer the known major fit",level:"improver",tags:["response","fit","description"],learnerSeat:"S",hand:{S:"K942",H:"83",D:"A74",C:"QJ95"},auction:auction("N",entries(["N",bid(1,"S")],["E",P])),prompt:"Partner opened 1♠. What is your call?",preferredCall:bid(3,"S"),acceptableCalls:[bid(2,"S")],explanation:"The important message is the spade fit. Pilot Natural treats 3♠ as a constructive invitation with this strength; 2♠ is retained as an acceptable teaching alternative.",misconception:"A system agreement can change the exact raise, so the explanation must state the agreement rather than claim universality."},
  {id:"pass-after-opening",versionId:"pass-after-opening-v1",explanationVersionId:"pass-after-opening-explanation-v1",conceptVersionId:"hand-evaluation-v1",title:"Pass with insufficient responding values",level:"beginner",tags:["response","pass","evaluation"],learnerSeat:"S",hand:{S:"84",H:"Q73",D:"J842",C:"T963"},auction:auction("N",entries(["N",bid(1,"H")],["E",P])),prompt:"Partner opened 1♥ and East passed. What is your call?",preferredCall:P,acceptableCalls:[],explanation:"This hand is too weak for a normal response. Pass communicates the limit of the hand rather than keeping the auction alive without sufficient values.",misconception:"Responder is not required to bid simply because partner opened."},
  // Stayman and Jacoby transfers: the pilot system already teaches opening
  // and responding to 1NT, so the tool that finds a 4-4 major fit and the
  // convention that keeps the stronger hand hidden as declarer are natural
  // extensions of the same auction, not a new system.
  {id:"stayman-inquiry",versionId:"stayman-inquiry-v1",explanationVersionId:"stayman-inquiry-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Ask for a major with Stayman",level:"improver",tags:["response","notrump","stayman"],learnerSeat:"S",hand:{S:"KJ73",H:"84",D:"AQ72",C:"953"},auction:auction("N",entries(["N",bid(1,"NT")],["E",P])),prompt:"Partner opened a 15–17 1NT and East passed. What is your call?",preferredCall:bid(2,"C"),acceptableCalls:[],explanation:"With four spades and enough strength to explore game opposite a 15–17 notrump, 2♣ (Stayman) asks partner to show a four-card major before the partnership settles the final contract.",misconception:"Raising straight to 2NT or 3NT here would bury a possible 4-4 spade fit that plays better than notrump; ask first."},
  {id:"stayman-show-major",versionId:"stayman-show-major-v1",explanationVersionId:"stayman-show-major-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Answer partner's Stayman ask",level:"improver",tags:["opening","notrump","stayman"],learnerSeat:"S",hand:{S:"K72",H:"KQ85",D:"AJ4",C:"K92"},auction:auction("S",entries(["S",bid(1,"NT")],["W",P],["N",bid(2,"C")],["E",P])),prompt:"You opened a 15–17 1NT and partner bid 2♣ (Stayman), asking about a four-card major. West and East have passed throughout. What is your call?",preferredCall:bid(2,"H"),acceptableCalls:[],explanation:"Partner's 2♣ asks whether you hold a four-card major. With four hearts, show them by bidding 2♥ — the cheaper major is shown first when only one major qualifies.",misconception:"Do not re-describe your notrump strength here; Stayman asks a direct question and expects a direct major-or-denial answer."},
  {id:"jacoby-transfer-hearts",versionId:"jacoby-transfer-hearts-v1",explanationVersionId:"jacoby-transfer-hearts-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Transfer to a five-card heart suit",level:"improver",tags:["response","notrump","transfer"],learnerSeat:"S",hand:{S:"84",H:"KJ973",D:"Q72",C:"953"},auction:auction("N",entries(["N",bid(1,"NT")],["E",P])),prompt:"Partner opened a 15–17 1NT and East passed. What is your call?",preferredCall:bid(2,"D"),acceptableCalls:[],explanation:"With five or more hearts, transfer with 2♦; partner is expected to complete the transfer by bidding 2♥, which keeps the stronger notrump hand as declarer.",misconception:"Bidding 2♥ directly would show the suit but hand the defence a clear look at the weaker hand as declarer — the transfer keeps that hidden."},
  {id:"complete-the-transfer",versionId:"complete-the-transfer-v1",explanationVersionId:"complete-the-transfer-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Complete partner's transfer",level:"improver",tags:["opening","notrump","transfer"],learnerSeat:"S",hand:{S:"AK4",H:"Q83",D:"KJ72",C:"K95"},auction:auction("S",entries(["S",bid(1,"NT")],["W",P],["N",bid(2,"D")],["E",P])),prompt:"You opened a 15–17 1NT. Partner bid 2♦, a transfer showing five or more hearts, and West and East have passed throughout. What is your call?",preferredCall:bid(2,"H"),acceptableCalls:[],explanation:"2♦ is a transfer, not a natural bid. Complete it by bidding 2♥ almost automatically, regardless of your own heart holding, so partner's suit — and the stronger hand — stays hidden from the opening lead.",misconception:"This is not a judgment decision about your own hand; declining or re-evaluating here defeats the purpose of the transfer."},
  // Competitive auctions: the auction engine already enforces double/redouble
  // legality correctly, but no item exercised it before now — every prior
  // item had a silent opponent. These give South a live opponent's opening.
  {id:"simple-overcall",versionId:"simple-overcall-v1",explanationVersionId:"simple-overcall-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Overcall with a strong long suit",level:"improver",tags:["overcall","competitive","suit-quality"],learnerSeat:"S",hand:{S:"KQJ842",H:"K73",D:"92",C:"75"},auction:auction("E",entries(["E",bid(1,"D")])),prompt:"East, on your right, opened 1♦. What is your call?",preferredCall:bid(1,"S"),acceptableCalls:[],explanation:"A strong six-card suit headed by three honours is enough shape to compete for the auction with 1♠, even without a full opening hand — it also points partner toward a good opening lead if the opponents end up declaring.",misconception:"An overcall does not need the same strength as an opening bid; a good long suit can be enough reason to compete rather than pass."},
  {id:"takeout-double-shape",versionId:"takeout-double-shape-v1",explanationVersionId:"takeout-double-shape-explanation-v1",conceptVersionId:"auction-contract-v1",title:"Recognise a takeout-double shape",level:"improver",tags:["double","competitive","takeout"],learnerSeat:"S",hand:{S:"AQ84",H:"3",D:"KJ72",C:"Q985"},auction:auction("E",entries(["E",bid(1,"H")])),prompt:"East, on your right, opened 1♥. What is your call?",preferredCall:{type:"double"},acceptableCalls:[],explanation:"Shortness in the opponents' suit, support for the other three suits, and opening-range values is the classic takeout-double shape. It asks partner to choose a suit rather than showing one of your own.",misconception:"This double asks for takeout, not penalty — it does not promise diamonds or clubs specifically, and partner is expected to bid, not pass, unless they hold a strong hand of their own."},
  {id:"respond-to-takeout-double",versionId:"respond-to-takeout-double-v1",explanationVersionId:"respond-to-takeout-double-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Respond to partner's takeout double",level:"improver",tags:["double","competitive","response"],learnerSeat:"S",hand:{S:"J9732",H:"84",D:"K86",C:"942"},auction:auction("W",entries(["W",bid(1,"H")],["N",{type:"double"}],["E",P])),prompt:"West opened 1♥, partner doubled for takeout, and East passed. What is your call?",preferredCall:bid(1,"S"),acceptableCalls:[],explanation:"A takeout double must not be passed with a weak hand and no real interest in penalising the opponents. With five spades available at the cheap one level, that is the clear, near-obligatory response.",misconception:"Passing here converts the double to penalty against an opponent's simple 1♥ opening — almost never the intended meaning of a partnership's takeout double."},
  {id:"raise-partners-overcall",versionId:"raise-partners-overcall-v1",explanationVersionId:"raise-partners-overcall-explanation-v1",conceptVersionId:"partnership-fit-v1",title:"Raise partner's overcall",level:"improver",tags:["overcall","competitive","raise"],learnerSeat:"S",hand:{S:"Q874",H:"K93",D:"742",C:"985"},auction:auction("W",entries(["W",bid(1,"D")],["N",bid(1,"S")],["E",P])),prompt:"West opened 1♦, partner overcalled 1♠, and East passed. What is your call?",preferredCall:bid(2,"S"),acceptableCalls:[],explanation:"Raising partner's overcall works like raising an opening bid: with four-card support and a working hand, competing to 2♠ makes it harder for the opponents to find their own best contract.",misconception:"An overcall does not need full opening strength to raise — the known fit and the competitive value of taking bidding space matter as much as raw high-card points."},
] as const;

// A deliberately short diagnostic, not a claim to measure a learner's
// complete bidding ability. Placement always asks exactly four calls, but
// draws them fresh from the pools below so a retake exercises different
// judgements. The exact chosen versions are pinned onto each assessment row,
// keeping a historic result interpretable after the library evolves.
export const PLACEMENT_BIDDING_ITEM_VERSION_IDS = [
  "open-five-card-major-v1",
  "raise-major-fit-v1",
  "one-notrump-opening-v1",
  "notrump-game-v1",
] as const;

const PLACEMENT_POOL_CORE = [
  "open-five-card-major-v1", "pass-below-opening-v1", "raise-major-fit-v1",
  "respond-one-notrump-v1", "one-notrump-opening-v1", "open-longer-minor-v1",
  "pass-after-opening-v1", "respond-new-major-v1",
] as const;

const PLACEMENT_POOL_STRETCH = [
  "notrump-game-v1", "major-game-raise-v1", "prefer-major-fit-v1", "balanced-rebid-game-v1",
  "stayman-inquiry-v1", "jacoby-transfer-hearts-v1", "simple-overcall-v1", "takeout-double-shape-v1",
] as const;

export type PlacementDifficulty = "foundation" | "developing" | "advanced";

/** Deterministic Fisher–Yates from a numeric seed, so a given seed always
 *  yields the same sample — the chosen versions are then persisted anyway. */
function seededSample<T>(pool: readonly T[], count: number, seed: number): T[] {
  const arr = pool.slice();
  let s = (seed >>> 0) || 1;
  for (let i = arr.length - 1; i > 0; i--) {
    s = Math.imul(s ^ (s >>> 15), s | 1) >>> 0;
    const j = s % (i + 1);
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr.slice(0, count);
}

/** Four reviewed bidding items for one placement attempt: more "stretch"
 *  items as the difficulty rises, the remainder from the core pool. */
export function selectPlacementBiddingItems(difficulty: PlacementDifficulty, seed: number): string[] {
  const stretch = difficulty === "foundation" ? 1 : difficulty === "developing" ? 2 : 3;
  return [
    ...seededSample(PLACEMENT_POOL_CORE, 4 - stretch, seed),
    ...seededSample(PLACEMENT_POOL_STRETCH, stretch, (seed ^ 0x9e3779b9) >>> 0),
  ];
}

export function biddingItemByVersion(versionId: string): ReviewedBiddingItem | undefined {
  return REVIEWED_BIDDING_ITEMS.find((item) => item.versionId === versionId);
}

// Fail fast at module load if a pool ever references an unknown reviewed item.
for (const versionId of [...PLACEMENT_POOL_CORE, ...PLACEMENT_POOL_STRETCH]) {
  if (!biddingItemByVersion(versionId)) throw new Error(`Placement bidding pool references unknown reviewed item ${versionId}`);
}
