import { describe, expect, it } from "vitest";
import { canSubmitSessionFeedback } from "@/lib/server/booking/sessionFeedback";

describe("session feedback eligibility", () => {
  it("opens for completed sessions and same-day sessions marked present", () => {
    expect(canSubmitSessionFeedback("completed", null)).toBe(true);
    expect(canSubmitSessionFeedback("today", true)).toBe(true);
  });

  it("stays closed for upcoming sessions and learners marked absent", () => {
    expect(canSubmitSessionFeedback("upcoming", true)).toBe(false);
    expect(canSubmitSessionFeedback("today", null)).toBe(false);
    expect(canSubmitSessionFeedback("completed", false)).toBe(false);
  });
});
