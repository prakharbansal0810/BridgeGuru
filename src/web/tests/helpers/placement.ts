import { request } from "./testRequest";

/** Advance the four-call placement diagnostic without coupling play-engine tests to answer keys. */
export async function completePlacementBidding(cookie: string, assessmentId: string) {
  let state = (await request().get("/learner-quiz/deal").set("Cookie", cookie)).body;
  for (let i = 0; i < 10 && state.status === "bidding_in_progress"; i++) {
    state = (await request().post("/learner-quiz/bid").set("Cookie", cookie).send({
      assessmentId,
      itemVersionId: state.bidding.item.versionId,
      call: { type: "pass" },
    })).body;
  }
  return state;
}
