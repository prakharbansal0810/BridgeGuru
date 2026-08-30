import "server-only";
import type { Deal, DecisionPoint, Suit } from "../bridge/types";
import { defineDeal, type DealSpec } from "../bridge/dealBuilder";

// Authored deals for the solo defence trainer. The learner always sits
// West and defends; East is a signalling bot, South declares and North is
// dummy (both played double-dummy). Each deal names one defensive idea and
// pins `parDefenderTricks` — the tricks best defence takes against best
// declarer play, computed once with the solver and checked in
// tests/defenceTrainer.test.ts so a bad spec cannot ship. NOT yet reviewed
// by an instructor.
//
// `decisionPoint` is a placeholder required by the Deal type; the defence
// trainer never routes through evaluateDecisionPoint. It is set to a suit
// the learner's partner (the E defender bot) should not volunteer, which is
// exactly the "never open this suit" behaviour that field already drives.

/**
 * The defence ladder: nine rungs, each a skill family in the classic
 * teaching order. A rung can have zero authored deals yet — the trainer
 * shows it as "coming soon" — so instructors can fill the curriculum in
 * without a code change to the ladder itself.
 */
export interface DefenceRung {
  rung: number;
  skill: string;
  blurb: string;
}
export const DEFENCE_RUNGS: readonly DefenceRung[] = [
  { rung: 1, skill: "Choose the opening lead", blurb: "Length before strength against notrump; the killing lead against a suit." },
  { rung: 2, skill: "Take your tricks in time", blurb: "Cash your winners before declarer can pitch losers or draw trumps." },
  { rung: 3, skill: "Defend as a partnership", blurb: "Third hand high, return partner's suit, don't block it." },
  { rung: 4, skill: "Attack declarer's entries", blurb: "Hold up, duck, and cut the link to a long suit." },
  { rung: 5, skill: "Count signals", blurb: "High–low shows an even number; read it to know when a suit runs." },
  { rung: 6, skill: "Suit-preference signals", blurb: "The size of a forced card points partner to the right switch." },
  { rung: 7, skill: "Signalling under competition", blurb: "Attitude and count when the opponents have bid your suit." },
  { rung: 8, skill: "Count declarer's hand", blurb: "Add the bidding and the early tricks; place every missing card." },
  { rung: 9, skill: "The killing switch", blurb: "See the whole deal, then find the one shift that beats it." },
];
export const defenceRung = (rung: number): DefenceRung | undefined => DEFENCE_RUNGS.find((r) => r.rung === rung);

export interface DefenceDeal {
  versionId: string;
  /** Position on the defence ladder, 1 = most fundamental. */
  rung: number;
  /** The skill family this rung teaches. */
  skill: string;
  theme: string;
  title: string;
  brief: string;
  /** One line of bidding context — the auction the lead is made against. */
  auctionNote: string;
  keyIdea: string;
  /** Tricks the defence should take with best play on both sides. */
  parDefenderTricks: number;
  /**
   * If set, the learner can replay the exact same deal from declarer's
   * chair once they've defended it — "now you try to make it". South's
   * hand becomes theirs and East/West are the bot.
   */
  bothSides?: { keyIdea: string };
  spec: DealSpec;
}

const placeholder = (suit: Suit): DecisionPoint => ({ type: "finesse", suit });

export const DEFENCE_DEALS: readonly DefenceDeal[] = [
  {
    versionId: "defence-lead-your-long-suit-v1",
    rung: 1,
    skill: "Choose the opening lead",
    theme: "Choose the opening lead",
    title: "Lead your suit, not your ace",
    auctionNote: "Uncontested bidding to 3NT by South. No opponent suit to lead — it is your choice.",
    brief:
      "You are on lead against 3NT with a five-card major and a scattering of high cards. Cashing the ace looks safe, but it wastes the tempo you need to set your long suit going.",
    keyIdea:
      "Against notrump, length wins the race. Lead the fourth-best of your longest, strongest suit and keep your side entry (the ace) to get back in and cash it.",
    parDefenderTricks: 5,
    bothSides: {
      keyIdea: "From declarer's side: you must knock out West's outside entry and hold up in their long suit until the count is right.",
    },
    spec: {
      hands: {
        S: "QT5 A42 T732 T54",
        N: "K96 T83 AK4 AKJ9",
        E: "J872 Q6 QJ95 763",
        W: "A43 KJ975 86 Q82",
      },
      contract: { level: 3, strain: "NT", declarer: "S" },
      dummy: "N",
      openingLeader: "W",
      decisionPoint: placeholder("C"),
    },
  },
  {
    versionId: "defence-cash-your-suit-v1",
    rung: 2,
    skill: "Take your tricks in time",
    theme: "Take your tricks",
    title: "Cash your long suit",
    auctionNote: "Uncontested bidding to 3NT by South. Nothing in the auction points you away from your own suit.",
    brief:
      "You have a solid five-card spade suit ready to run against 3NT. Take your tricks — from the top — before declarer can develop enough of their own.",
    keyIdea:
      "With a running suit headed by A-K-Q, lead it and cash out. Switching suits or leading a low card just hands declarer the tempo to set up their tricks first.",
    parDefenderTricks: 6,
    spec: {
      hands: {
        S: "T65 QJ2 A83 KQ94",
        N: "J98 AK5 Q64 T732",
        E: "73 T974 JT72 A85",
        W: "AKQ42 863 K95 J6",
      },
      contract: { level: 3, strain: "NT", declarer: "S" },
      dummy: "N",
      openingLeader: "W",
      decisionPoint: placeholder("H"),
    },
  },
  {
    versionId: "defence-third-hand-high-return-v1",
    rung: 3,
    skill: "Defend as a partnership",
    theme: "Third hand high, then return",
    title: "Lead low, partner plays high",
    auctionNote: "Uncontested bidding to 3NT by South. Lead your own long suit.",
    brief:
      "You lead your long suit against 3NT. If partner ducks, declarer steals a cheap trick — partner has to go up with an honour, then give the suit back to you.",
    keyIdea:
      "Fourth best from your longest suit; partner plays the highest card they can afford (third hand high) so declarer can't win cheaply, then returns your suit. It is worth a trick or two even when the contract still makes.",
    parDefenderTricks: 3,
    spec: {
      hands: {
        S: "T7 QJT4 JT63 AKT",
        N: "QJ9 A75 AK9 Q752",
        E: "K86 K932 Q85 J84",
        W: "A5432 86 742 963",
      },
      contract: { level: 3, strain: "NT", declarer: "S" },
      dummy: "N",
      openingLeader: "W",
      decisionPoint: placeholder("D"),
    },
  },
  {
    versionId: "defence-hold-up-the-ace-v1",
    rung: 4,
    skill: "Attack declarer's entries",
    theme: "Hold up your ace",
    title: "Duck until it hurts declarer",
    auctionNote: "Uncontested bidding to 3NT by South. Dummy will appear with a long diamond suit and no outside entry.",
    brief:
      "Declarer is driving out your ♦A to reach a long diamond suit in dummy. Dummy has no other entry — so the later you take your ace, the more of those diamonds die with it.",
    keyIdea:
      "When declarer attacks a suit you guard with the ace and dummy has no outside entry, hold up until declarer's own hand is void. Dummy's established winners are then stranded.",
    parDefenderTricks: 5,
    bothSides: {
      keyIdea: "From declarer's side: rely on the long diamonds only if you can reach them — count West's guard and hope the hold-up is one trick short.",
    },
    spec: {
      hands: {
        S: "AKQ6 A43 52 AK42",
        N: "J87 952 KQJT3 85",
        E: "T942 J7 964 QT73",
        W: "53 KQT86 A87 J96",
      },
      contract: { level: 3, strain: "NT", declarer: "S" },
      dummy: "N",
      openingLeader: "W",
      decisionPoint: placeholder("S"),
    },
  },
];

export function defenceDealByVersion(versionId: string): DefenceDeal | undefined {
  return DEFENCE_DEALS.find((deal) => deal.versionId === versionId);
}

/** Parse + validate one defence deal's spec into a playable Deal. */
export function buildDefenceDeal(versionId: string): Deal {
  const authored = defenceDealByVersion(versionId);
  if (!authored) throw new Error(`Unknown defence deal ${versionId}`);
  return defineDeal(authored.spec);
}
