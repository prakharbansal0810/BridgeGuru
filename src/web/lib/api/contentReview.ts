import { get, post } from "./client";
import type { ContentReviewBoard } from "./types";

export const contentReviewApi = {
  contentReviewBoard: () => get<ContentReviewBoard>("/admin/content-review"),
  setContentReview: (input: { itemKind: string; itemId: string; status: "pending" | "reviewed" | "flagged"; note?: string }) =>
    post<ContentReviewBoard>("/admin/content-review", input),
};
