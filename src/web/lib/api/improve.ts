import { get } from "./client";
import type { WeaknessProfile } from "./types";

export const improveApi = {
  weaknessProfile: () => get<WeaknessProfile>("/improve"),
};
