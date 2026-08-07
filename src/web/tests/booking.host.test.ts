import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
// See booking.instructor.test.ts's identical import for why this is needed.
import { signupIpLimiter, verifyLimiter } from "@/lib/server/rateLimit";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { verifyEmail } from "./helpers/verify";

// See booking.instructor.test.ts's signup() for why this verifies immediately.
async function signup(email: string, role: "seeker" | "host" = "seeker") {
  const res = await request().post("/auth/signup").send({
    email,
    password: "password1",
    displayName: `Test ${role}`,
    role,
  });
  await verifyEmail(email);
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

async function createVerifiedHost(userId: string, holidays: string[] = []) {
  await prisma.hostProfile.create({
    data: {
      userId,
      city: "Bengaluru",
      timezone: "IST",
      credential: "ACBL 300 master points",
      bio: "Test host bio.",
      standard: "improver",
      system: "2/1 Game Force",
      modes: ["online"],
      scheduleFrom: new Date("2026-08-01"),
      scheduleTo: new Date("2027-02-01"),
      slots: [{ day: "Tue", start: 19, end: 20, cap: 1, enrolled: 0 }],
      rates: [{ region: "IN", fee: 400 }],
      holidays,
    },
  });
}

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
  verifyLimiter.resetKey("direct");
});

describe("POST /hosts/:userId/bookings", () => {
  it("creates a host booking and increments the slot's enrolled count", async () => {
    const host = await signup("host1@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("seeker1@example.in");

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 8, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-11" });

    expect(res.status).toBe(201);
    expect(res.body.booking.totalSessions).toBe(8);

    const profile = await prisma.hostProfile.findUniqueOrThrow({ where: { userId: host.userId } });
    const slots = profile.slots as unknown as { enrolled: number }[];
    expect(slots[0]?.enrolled).toBe(1);
  });

  it("refuses to overbook a full (cap:1) slot", async () => {
    const host = await signup("host2@example.in", "host");
    await createVerifiedHost(host.userId);
    const seekerA = await signup("seekerA2@example.in");
    const seekerB = await signup("seekerB2@example.in");

    const first = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seekerA.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(first.status).toBe(201);

    const second = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seekerB.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(second.status).toBe(409);
  });

  it("404s against a host with no verified profile", async () => {
    const host = await signup("host3@example.in", "host"); // never verified
    const seeker = await signup("seeker3@example.in");

    const res = await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 4, paymentMethod: "Card", amount: 1000, region: "IN" });
    expect(res.status).toBe(404);
  });
});

describe("GET /hosts/me/occurrences", () => {
  it("reports the exact booked week count as dated occurrences", async () => {
    const host = await signup("host4@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("seeker4@example.in");

    await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 6, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-11" });

    const view = await request().get("/hosts/me/occurrences").set("Cookie", host.cookie);
    expect(view.status).toBe(200);
    expect(view.body.occurrences).toHaveLength(6);
    expect(view.body.occurrences[0].roster[0].learnerId).toBe(seeker.userId);
  });

  it("skips a declared holiday date", async () => {
    // Slot 0 is Tue 19-20; 6 weekly sessions from 2026-08-11 (a Tuesday)
    // imply 08-11, 08-18, 08-25, 09-01, 09-08, 09-15 — declare the third a
    // holiday and expect exactly 5 occurrences back, not 6.
    const host = await signup("host6@example.in", "host");
    await createVerifiedHost(host.userId, ["2026-08-25"]);
    const seeker = await signup("seeker6@example.in");

    await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 6, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-11" });

    const view = await request().get("/hosts/me/occurrences").set("Cookie", host.cookie);
    expect(view.body.occurrences).toHaveLength(5);
    expect(view.body.occurrences.map((o: { date: string }) => o.date)).not.toContain("2026-08-25");
  });
});

describe("GET /seekers/me/bookings", () => {
  it("lists the signed-in seeker's own host bookings", async () => {
    const host = await signup("host5@example.in", "host");
    await createVerifiedHost(host.userId);
    const seeker = await signup("seeker5@example.in");

    await request()
      .post(`/hosts/${host.userId}/bookings`)
      .set("Cookie", seeker.cookie)
      .send({ slotIndex: 0, totalSessions: 6, paymentMethod: "Card", amount: 1000, region: "IN", startDate: "2026-08-11" });

    const res = await request().get("/seekers/me/bookings").set("Cookie", seeker.cookie);
    expect(res.status).toBe(200);
    expect(res.body.bookings).toHaveLength(1);
    expect(res.body.bookings[0].hostId).toBe(host.userId);
    expect(res.body.bookings[0].day).toBe("Tue");
    expect(res.body.bookings[0].totalSessions).toBe(6);
  });
});
