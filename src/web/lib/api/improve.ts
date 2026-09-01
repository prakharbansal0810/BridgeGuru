import { get } from "./client";
import type { SkillRating, WeaknessProfile } from "./types";

export const improveApi = {
  weaknessProfile: () => get<WeaknessProfile>("/improve"),
  skillRating: () => get<SkillRating>("/rating"),
};
