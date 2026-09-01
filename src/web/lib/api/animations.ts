import { get, patch, post } from "./client";
import type { AnimationDocument, AnimationDraft, BuildDealPlayResult, DealStrain } from "./types";

export const animationsApi = {
  /** Full studio payload — drafts plus whether AI polish is enabled for this instructor. */
  animationStudio: () => get<{ drafts: AnimationDraft[]; aiEnabled: boolean }>("/animation-studio"),
  /** Just the instructor's animation drafts (used by the lesson builder's attach picker). */
  animationDrafts: () => get<{ drafts: AnimationDraft[] }>("/animation-studio").then((r) => r.drafts),
  createAnimationDraft: (input: { conceptVersionId: string; teachingAngle: string }) => post<AnimationDraft>("/animation-studio", input),
  reviseAnimationDraft: (id: string, document: AnimationDocument, note?: string) => patch<AnimationDraft>(`/animation-studio/${id}`, { document, note }),
  setAnimationStatus: (id: string, status: "draft" | "ready") => post<AnimationDraft>(`/animation-studio/${id}/status`, { status }),
  polishAnimation: (id: string, brief: string) => post<AnimationDraft>(`/animation-studio/${id}/polish`, { brief }),
  importAnimation: (document: AnimationDocument) => post<AnimationDraft>("/animation-studio/import", { document }),
  buildDealPlay: (input: { hands: Record<"N" | "E" | "S" | "W", string[]>; level: number; strain: DealStrain; declarer: "N" | "E" | "S" | "W" }) =>
    post<BuildDealPlayResult>("/animation-studio/deal-play", input),
};
