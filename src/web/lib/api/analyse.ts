import { post } from "./client";
import type { HandAnalysis } from "./types";

export interface AnalyseHandInput {
  format: "lin" | "pbn" | "fields";
  text?: string;
  fields?: { n: string; e: string; s: string; w: string; contract: string; declarer: string; plays?: string };
  grade?: "declarer" | "defenders";
}

export const analyseApi = {
  analyseHand: (input: AnalyseHandInput) => post<HandAnalysis>("/analyse", input),
};
