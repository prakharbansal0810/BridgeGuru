import { get, post } from "./client";
import type { BridgeCard, BridgeSeat, MyPuzzlesResponse, PublicPuzzle } from "./types";

type PlayLog = { seat: BridgeSeat; card: BridgeCard }[];

export const puzzleApi = {
  myPuzzles: () => get<MyPuzzlesResponse>("/puzzles"),
  createPuzzle: (input: { title: string; source: "analyse" | "rush" | "defence" | "custom"; seat: BridgeSeat; dealData: unknown; playLog: PlayLog; assignToLearnerId?: string }) =>
    post<{ puzzle: PublicPuzzle }>("/puzzles", input),
  generatePuzzle: (mode: "declarer" | "defence") => post<{ puzzle: PublicPuzzle }>("/puzzles/generate", { mode }),
  // public — no auth
  puzzle: (slug: string) => get<PublicPuzzle>(`/puzzles/${slug}`),
  solvePuzzle: (slug: string, card: BridgeCard) =>
    post<{ correct: boolean; bestCards: string[]; tricksLost: number }>(`/puzzles/${slug}/solve`, { card }),
};
