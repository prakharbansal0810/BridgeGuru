import { get, patch, post } from "./client";
import type { AnimationDocument, AnimationDraft } from "./types";

export const animationsApi = {
  animationDrafts: () => get<{ drafts: AnimationDraft[] }>("/animation-studio").then((response) => response.drafts),
  createAnimationDraft: (input: { conceptVersionId: string; teachingAngle: string }) => post<AnimationDraft>("/animation-studio", input),
  reviseAnimationDraft: (id: string, document: AnimationDocument, note?: string) => patch<AnimationDraft>(`/animation-studio/${id}`, { document, note }),
  setAnimationStatus: (id: string, status: "draft" | "ready") => post<AnimationDraft>(`/animation-studio/${id}/status`, { status }),
};
