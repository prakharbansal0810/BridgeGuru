import { get } from "./client";
import type { JoinAccess } from "./types";

export const videoApi = {
  joinClass: (instructorId: string, slotIndex: number, date: string) =>
    get<JoinAccess>(`/instructors/${instructorId}/occurrences/${slotIndex}/${date}/join`),
};
