import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { deactivateUser } from "@/lib/server/identity/service";
import { getSessionCookie } from "./helpers/cookie";
import { resetDb } from "./helpers/resetDb";

let guardianId: string;

beforeEach(async () => {
  await resetDb();
  const signup = await request().post("/auth/signup").send({
    email: "protectedguardian@example.in",
    password: "password1",
    displayName: "Protected Guardian",
    role: "learner",
  });
  guardianId = signup.body.user.id;
  const cookie = getSessionCookie(signup);
  await request().post("/auth/children").set("Cookie", cookie).send({ name: "ProtectedChild" });
});

describe("guardian deactivation with an active child", () => {
  it("deactivateUser() throws a friendly 409 instead of deactivating", async () => {
    await expect(deactivateUser(guardianId)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/children linked/),
    });

    const stillActive = await prisma.user.findUniqueOrThrow({ where: { id: guardianId } });
    expect(stillActive.status).toBe("active");
  });

  it("the database itself rejects a raw delete, bypassing the service layer entirely", async () => {
    await expect(prisma.user.delete({ where: { id: guardianId } })).rejects.toMatchObject({ code: "P2003" });

    const stillExists = await prisma.user.findUnique({ where: { id: guardianId } });
    expect(stillExists).not.toBeNull();
  });

  it("deactivateUser() succeeds once the child is removed first, and revokes every session", async () => {
    await prisma.guardianship.deleteMany({ where: { guardianId } });
    await prisma.user.deleteMany({ where: { username: { startsWith: "protectedchild" } } });

    await expect(deactivateUser(guardianId)).resolves.toBeUndefined();

    // The row is never deleted — only status changes and sessions clear.
    const user = await prisma.user.findUniqueOrThrow({ where: { id: guardianId } });
    expect(user.status).toBe("deactivated");
    const sessionCount = await prisma.session.count({ where: { userId: guardianId } });
    expect(sessionCount).toBe(0);
  });
});
