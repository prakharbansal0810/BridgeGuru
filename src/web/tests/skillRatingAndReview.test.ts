import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { prisma } from "@/lib/server/db";
import { signupIpLimiter, countingTrainerLimiter, weaknessProfileLimiter } from "@/lib/server/rateLimit";

async function signup(email: string, role: "learner" | "admin" = "learner") {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: email.split("@")[0], role: "learner" });
  const userId = res.body.user.id as string;
  if (role === "admin") await prisma.roleGrant.create({ data: { userId, role: "admin" } });
  return { cookie: getSessionCookie(res), userId };
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("skill rating", () => {
  it("is unrated with no data, then produces a number + pillars after a counting drill", async () => {
    const learner = await signup("rating-user@example.in");
    weaknessProfileLimiter.resetKey(learner.userId);

    const empty = await request().get("/rating").set("Cookie", learner.cookie);
    expect(empty.status).toBe(200);
    expect(empty.body.overall).toBeNull();
    expect(empty.body.band).toBe("Unrated");

    countingTrainerLimiter.resetKey(learner.userId);
    let s = (await request().post("/counting").set("Cookie", learner.cookie)).body;
    const id = s.id as string;
    while (s.status === "in_progress") {
      const row = await prisma.countingSession.findUniqueOrThrow({ where: { id } });
      const q = (row.questions as Array<{ index: number; answer: number }>).find((x) => x.index === s.current.index)!;
      s = (await request().post(`/counting/${id}/answer`).set("Cookie", learner.cookie).send({ value: q.answer })).body;
    }

    const rated = await request().get("/rating").set("Cookie", learner.cookie);
    expect(rated.body.overall).toBeGreaterThan(700);
    expect(rated.body.overall).toBeLessThan(1600);
    expect(rated.body.band.length).toBeGreaterThan(0);
    const counting = rated.body.pillars.find((p: { key: string }) => p.key === "counting");
    expect(counting).toBeTruthy();
    expect(counting.value).toBeGreaterThan(1000); // perfect drill lifts it
    expect(counting.note).toMatch(/counting questions right/);
  }, 60000);
});

describe("content review checklist (admin)", () => {
  it("gates non-admins", async () => {
    const learner = await signup("review-nonadmin@example.in");
    expect((await request().get("/admin/content-review").set("Cookie", learner.cookie)).status).toBe(403);
  });

  it("lists every content catalogue and marks the launch gate clear when card-play kinds are reviewed", async () => {
    const admin = await signup("review-admin@example.in", "admin");

    const board = await request().get("/admin/content-review").set("Cookie", admin.cookie);
    expect(board.status).toBe(200);
    const kinds = board.body.groups.map((g: { kind: string }) => g.kind);
    expect(kinds).toEqual(["foundation", "foundation_depth", "mistake_theme", "skeleton", "defence_deal", "bidding_item", "principle"]);
    expect(board.body.summary.launchReady).toBe(false);
    expect(board.body.summary.total).toBeGreaterThan(20);

    // Review every launch-critical item.
    let latest = board.body;
    for (const g of board.body.groups) {
      if (!g.launchCritical) continue;
      for (const item of g.items) {
        latest = (await request().post("/admin/content-review").set("Cookie", admin.cookie).send({ itemKind: item.kind, itemId: item.id, status: "reviewed", note: "checked" })).body;
      }
    }
    expect(latest.summary.launchCriticalRemaining).toBe(0);
    expect(latest.summary.launchReady).toBe(true);

    // A flag re-opens the gate.
    const firstSkeleton = latest.groups.find((g: { kind: string }) => g.kind === "skeleton").items[0];
    const flagged = (await request().post("/admin/content-review").set("Cookie", admin.cookie).send({ itemKind: "skeleton", itemId: firstSkeleton.id, status: "flagged", note: "needs a fix" })).body;
    expect(flagged.summary.launchReady).toBe(false);
    expect(flagged.summary.flagged).toBe(1);
  }, 60000);
});
