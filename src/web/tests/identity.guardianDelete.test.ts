import { beforeEach, describe, expect, it } from "vitest";
import { request } from "./helpers/testRequest";

import { prisma } from "@/lib/server/db";
import { deleteUser } from "@/lib/server/identity/service";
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

describe("guardian deletion with an active child", () => {
  it("deleteUser() throws a friendly 409 instead of deleting", async () => {
    await expect(deleteUser(guardianId)).rejects.toMatchObject({
      status: 409,
      message: expect.stringMatching(/children linked/),
    });

    const stillExists = await prisma.user.findUnique({ where: { id: guardianId } });
    expect(stillExists).not.toBeNull();
  });

  it("the database itself rejects a raw delete, bypassing the service layer entirely", async () => {
    await expect(prisma.user.delete({ where: { id: guardianId } })).rejects.toMatchObject({ code: "P2003" });

    const stillExists = await prisma.user.findUnique({ where: { id: guardianId } });
    expect(stillExists).not.toBeNull();
  });

  it("deleteUser() succeeds once the child is removed first", async () => {
    await prisma.guardianship.deleteMany({ where: { guardianId } });
    await prisma.user.deleteMany({ where: { username: { startsWith: "protectedchild" } } });

    await expect(deleteUser(guardianId)).resolves.toBeUndefined();

    const stillExists = await prisma.user.findUnique({ where: { id: guardianId } });
    expect(stillExists).toBeNull();
  });
});
