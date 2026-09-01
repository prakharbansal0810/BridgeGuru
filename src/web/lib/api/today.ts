import { get } from "./client";
import type { DailyLoop } from "./types";

export const todayApi = {
  today: () => get<DailyLoop>("/today"),
};
