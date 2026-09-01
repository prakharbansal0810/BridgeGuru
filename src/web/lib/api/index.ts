// Single import point for every screen: `import { api } from "@/lib/api"`.
// Grouped by backend module (mirrors src/backend/src/modules/*) rather than
// flattened, so it's obvious which Express route family a call hits.
import { adminApi } from "./admin";
import { bookingApi } from "./booking";
import { identityApi } from "./identity";
import { learnerQuizApi } from "./learnerQuiz";
import { lessonsApi } from "./lessons";
import { marketplaceApi } from "./marketplace";
import { messagesApi } from "./messages";
import { paymentsApi } from "./payments";
import { videoApi } from "./video";
import { classNotesApi } from "./classNotes";
import { foundationsApi } from "./foundations";
import { biddingApi } from "./bidding";
import { animationsApi } from "./animations";
import { learningApi } from "./learning";
import { practiceApi } from "./practice";
import { improveApi } from "./improve";
import { defenceApi } from "./defence";
import { countingApi } from "./counting";
import { instructorCockpitApi } from "./instructorCockpit";
import { analyseApi } from "./analyse";
import { dailyApi } from "./daily";
import { contentReviewApi } from "./contentReview";
import { partnershipApi } from "./partnership";
import { curriculumApi } from "./curriculum";
import { rushApi } from "./rush";
import { puzzleApi } from "./puzzles";
import { todayApi } from "./today";

export const api = {
  ...identityApi,
  ...marketplaceApi,
  ...bookingApi,
  ...videoApi,
  ...classNotesApi,
  ...paymentsApi,
  ...adminApi,
  ...messagesApi,
  ...learnerQuizApi,
  ...lessonsApi,
  ...foundationsApi,
  ...biddingApi,
  ...animationsApi,
  ...learningApi,
  ...practiceApi,
  ...improveApi,
  ...defenceApi,
  ...countingApi,
  ...instructorCockpitApi,
  ...analyseApi,
  ...dailyApi,
  ...contentReviewApi,
  ...partnershipApi,
  ...curriculumApi,
  ...rushApi,
  ...puzzleApi,
  ...todayApi,
};

export { ApiError, BASE_URL } from "./client";
export * from "./types";
export * from "./drafts";
export { PAYMENT_METHOD_OPTIONS, type PaymentMethod } from "./payments";
export type { AdultSignupInput } from "./identity";
export type { CreateHostBookingInput, CreateInstructorBookingInput } from "./booking";
