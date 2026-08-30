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

export interface DefenceDeal {
  versionId: string;
  theme: string;
  title: string;
  brief: string;
  keyIdea: string;
  /** Tricks the defence should take with best play on both sides. */
  parDefenderTricks: number;
  spec: DealSpec;
}

const placeholder = (suit: Suit): DecisionPoint => ({ type: "finesse", suit });

export const DEFENCE_DEALS: readonly DefenceDeal[] = [
  {
    versionId: "defence-cash-your-suit-v1",
    theme: "Take your tricks",
    title: "Cash your long suit",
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
    theme: "Third hand high, then return",
    title: "Lead low, partner plays high",
    brief:
      "You lead your long suit against 3NT. Partner is under pressure to play an honour so your suit can run when you get in again.",
    keyIdea:
      "Fourth best from your longest suit; partner contributes the highest card they can afford (third hand high) to drive out declarer's stopper, then returns the suit so it cashes.",
    parDefenderTricks: 4,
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
