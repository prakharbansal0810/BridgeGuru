import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";
import { analyseHandLimiter, signupIpLimiter } from "@/lib/server/rateLimit";
import { importDeal } from "@/lib/server/bridge/handImport";

async function signup(email: string) {
  const res = await request().post("/auth/signup").send({ email, password: "password1", displayName: "Analyse", role: "learner" });
  return { cookie: getSessionCookie(res), userId: res.body.user.id as string };
}

const PBN = `[Deal "N:AQ742.K6.QJ7.T83 KJ9.QJ97.A62.AK6 T85.A854.KT9.QJ5 63.T32.8543.9742"]
[Declarer "S"]
[Contract "3NT"]
[Play "W"]
D4 D7 DA D9
C6 C5 C2 CT
*`;

// A full-board LIN: dealer S, S opens the NT and plays 3NT, opening lead ♦4.
const LIN =
  "pn|A,B,C,D|md|1ST85HA854DKT9CQJ5,S63HT32D8543C9742,SAQ742HK6DQJ7CT83|" +
  "mb|1N|mb|p|mb|3N|mb|p|mb|p|mb|p|" +
  "pc|D4|pc|D7|pc|DA|pc|D9|";

beforeEach(async () => {
  await resetDb();
  signupIpLimiter.resetKey("direct");
});

describe("handImport (pure)", () => {
  it("parses PBN, LIN and typed fields to the same deal + contract", () => {
    const pbn = importDeal({ format: "pbn", text: PBN });
    expect(pbn.contract).toEqual({ level: 3, strain: "NT", declarer: "S" });
    expect(pbn.dummy).toBe("N");
    expect(pbn.openingLeader).toBe("W");
    expect(pbn.hands.N).toHaveLength(13);
    expect(pbn.playedCards).toHaveLength(8);

    const lin = importDeal({ format: "lin", text: LIN });
    expect(lin.contract).toEqual({ level: 3, strain: "NT", declarer: "S" });
    expect(new Set(lin.hands.S.map((c) => `${c.suit}${c.rank}`))).toEqual(new Set(pbn.hands.S.map((c) => `${c.suit}${c.rank}`)));

    const fields = importDeal({
      format: "fields",
      fields: { n: "AQ742.K6.QJ7.T83", e: "KJ9.QJ97.A62.AK6", s: "T85.A854.KT9.QJ5", w: "63.T32.8543.9742", contract: "3NT", declarer: "S", plays: "D4 D7 DA D9" },
    });
    expect(fields.contract).toEqual(pbn.contract);
    expect(fields.playedCards).toHaveLength(4);
  });

  it("rejects a broken deal", () => {
    expect(() => importDeal({ format: "fields", fields: { n: "AQ742.K6.QJ7.T8", e: "KJ9.QJ97.A62.AK6", s: "T85.A854.KT9.QJ5", w: "63.T32.8543.9742", contract: "3NT", declarer: "S" } })).toThrow();
    expect(() => importDeal({ format: "pbn", text: "[Contract \"3NT\"]" })).toThrow();
  });
});

describe("POST /api/analyse", () => {
  it("grades a pasted PBN trick by trick", async () => {
    const user = await signup("analyse-pbn@example.in");
    analyseHandLimiter.resetKey(user.userId);
    const res = await request().post("/analyse").set("Cookie", user.cookie).send({ format: "pbn", text: PBN });
    expect(res.status).toBe(200);
    expect(res.body.contract).toBe("3NT by South");
    expect(res.body.declarer).toBe("S");
    expect(res.body.parDeclarerTricks + res.body.parDefenderTricks).toBe(13);
    expect(res.body.playsAnalysed).toBeGreaterThan(0);
    expect(Array.isArray(res.body.plays)).toBe(true);
    for (const p of res.body.plays) {
      expect(["N", "E", "S", "W"]).toContain(p.seat);
      expect(typeof p.wasOptimal).toBe("boolean");
    }
  }, 60000);

  it("grades a LIN board and can grade the defenders instead", async () => {
    const user = await signup("analyse-lin@example.in");
    analyseHandLimiter.resetKey(user.userId);
    const dec = await request().post("/analyse").set("Cookie", user.cookie).send({ format: "lin", text: LIN, grade: "declarer" });
    expect(dec.status).toBe(200);
    expect(dec.body.graded).toBe("declarer");
    expect(dec.body.plays.every((p: { seat: string }) => p.seat === "N" || p.seat === "S")).toBe(true);

    analyseHandLimiter.resetKey(user.userId);
    const def = await request().post("/analyse").set("Cookie", user.cookie).send({ format: "lin", text: LIN, grade: "defenders" });
    expect(def.body.graded).toBe("defenders");
    expect(def.body.plays.every((p: { seat: string }) => p.seat === "E" || p.seat === "W")).toBe(true);
  }, 60000);

  it("returns par only when no card play is supplied", async () => {
    const user = await signup("analyse-par@example.in");
    analyseHandLimiter.resetKey(user.userId);
    const res = await request()
      .post("/analyse")
      .set("Cookie", user.cookie)
      .send({ format: "fields", fields: { n: "AQ742.K6.QJ7.T83", e: "KJ9.QJ97.A62.AK6", s: "T85.A854.KT9.QJ5", w: "63.T32.8543.9742", contract: "3NT", declarer: "S" } });
    expect(res.status).toBe(200);
    expect(res.body.playsAnalysed).toBe(0);
    expect(res.body.plays).toEqual([]);
    expect(res.body.note).toMatch(/double-dummy result only/i);
  }, 60000);

  it("400s a deal that cannot be parsed", async () => {
    const user = await signup("analyse-bad@example.in");
    analyseHandLimiter.resetKey(user.userId);
    const res = await request().post("/analyse").set("Cookie", user.cookie).send({ format: "pbn", text: "not a deal" });
    expect(res.status).toBe(400);
  });
});
