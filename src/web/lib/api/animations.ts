import { get, patch, post } from "./client";
import type { AnimationDocument, AnimationDraft, BuildDealPlayResult, DealStrain } from "./types";

export const animationsApi = {
  animationDrafts: () => get<{ drafts: AnimationDraft[] }>("/animation-studio").then((response) => response.drafts),
  createAnimationDraft: (input: { conceptVersionId: string; teachingAngle: string }) => post<AnimationDraft>("/animation-studio", input),
  reviseAnimationDraft: (id: string, document: AnimationDocument, note?: string) => patch<AnimationDraft>(`/animation-studio/${id}`, { document, note }),
  setAnimationStatus: (id: string, status: "draft" | "ready") => post<AnimationDraft>(`/animation-studio/${id}/status`, { status }),
  buildDealPlay: (input: { hands: Record<"N" | "E" | "S" | "W", string[]>; level: number; strain: DealStrain; declarer: "N" | "E" | "S" | "W" }) =>
    post<BuildDealPlayResult>("/animation-studio/deal-play", input),
};
