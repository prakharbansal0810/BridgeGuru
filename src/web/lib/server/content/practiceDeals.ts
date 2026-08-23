import "server-only";

import { buildFinessePracticeDeal } from "../bridge/dealBuilder";
import type { Deal } from "../bridge/types";

export interface PracticeDealSummary {
  versionId: string;
  conceptVersionId: string;
  title: string;
  objective: string;
  contractLabel: string;
  defaultInstruction: string;
}

export const PRACTICE_DEALS: readonly PracticeDealSummary[] = [{
  versionId: "finesse-basic-v1",
  conceptVersionId: "finesse-v1",
  title: "Lead toward the queen",
  objective: "Recognise and preserve a simple finesse in a 3NT deal.",
  contractLabel: "3NT by South",
  defaultInstruction: "Before choosing a card, identify which opponent must hold the missing king and lead toward the queen without cashing the ace first.",
}];

export function practiceDealByVersion(versionId: string): PracticeDealSummary | undefined {
  return PRACTICE_DEALS.find((deal) => deal.versionId === versionId);
}

export function buildPracticeDeal(versionId: string): Deal | undefined {
  if (versionId === "finesse-basic-v1") return buildFinessePracticeDeal();
  return undefined;
}
