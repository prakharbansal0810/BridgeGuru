import { get, post } from "./client";
import type { BridgeCard, BridgeSeat, ClassDashboard, MyPuzzle, PublicPuzzle } from "./types";

type PlayLog = { seat: BridgeSeat; card: BridgeCard }[];

export const puzzleApi = {
  myPuzzles: () => get<{ puzzles: MyPuzzle[] }>("/puzzles"),
  createPuzzle: (input: { title: string; source: "analyse" | "rush" | "defence" | "custom"; seat: BridgeSeat; dealData: unknown; playLog: PlayLog }) =>
    post<{ puzzle: PublicPuzzle }>("/puzzles", input),
  generatePuzzle: (mode: "declarer" | "defence") => post<{ puzzle: PublicPuzzle }>("/puzzles/generate", { mode }),
  // public — no auth
  puzzle: (slug: string) => get<PublicPuzzle>(`/puzzles/${slug}`),
  solvePuzzle: (slug: string, card: BridgeCard) =>
    post<{ correct: boolean; bestCards: string[]; tricksLost: number }>(`/puzzles/${slug}/solve`, { card }),
  // instructor
  classDashboard: () => get<ClassDashboard>("/instructors/me/class"),
};
