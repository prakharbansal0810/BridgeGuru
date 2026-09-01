import { get, post } from "./client";
import type { CockpitLearnerDetail, CockpitRoster } from "./types";

export const instructorCockpitApi = {
  instructorCockpit: () => get<CockpitRoster>("/instructors/me/cockpit"),
  instructorCockpitLearner: (learnerId: string) =>
    get<CockpitLearnerDetail>(`/instructors/me/cockpit/${learnerId}`),
  sendCockpitDrill: (learnerId: string, theme: string, note?: string) =>
    post<{ assignmentId: string }>(`/instructors/me/cockpit/${learnerId}/assign`, { theme, note }),
};
