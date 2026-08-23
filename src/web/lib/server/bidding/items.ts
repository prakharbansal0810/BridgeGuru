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
] as const;

// A deliberately short diagnostic, not a claim to measure a learner's
// complete bidding ability. Pinning exact item versions on an assessment
// keeps historic results interpretable after the practice library evolves.
export const PLACEMENT_BIDDING_ITEM_VERSION_IDS = [
  "open-five-card-major-v1",
  "raise-major-fit-v1",
  "one-notrump-opening-v1",
  "notrump-game-v1",
] as const;

export function biddingItemByVersion(versionId: string): ReviewedBiddingItem | undefined {
  return REVIEWED_BIDDING_ITEMS.find((item) => item.versionId === versionId);
}
