import { describe, expect, it } from "vitest";
import type { PublicUser, Role } from "@/lib/api";
import { workspaceHref } from "@/lib/workspace";

function user(roles: Role[], child = false): PublicUser {
  return {
    id: "user-1",
    displayName: "Test User",
    email: "test@example.com",
    phone: null,
    username: null,
    dob: null,
    roles,
    createdAt: "2026-09-05T00:00:00.000Z",
    emailVerified: true,
    phoneVerified: false,
    learnerLevel: null,
    guardian: child ? { id: "guardian-1", name: "Guardian" } : null,
  };
}

describe("workspaceHref", () => {
  it.each([
    [["learner"], "/learner-dashboard"],
    [["seeker"], "/seeker-dashboard"],
    [["instructor"], "/instructor-dashboard"],
    [["host"], "/host-dashboard"],
    [["admin"], "/admin"],
  ] as [Role[], string][])("routes %s accounts to %s", (roles, href) => {
    expect(workspaceHref(user(roles))).toBe(href);
  });

  it("routes child accounts to the learner workspace", () => {
    expect(workspaceHref(user(["learner"], true))).toBe("/learner-dashboard");
  });

  it("uses the navigation's role priority for multi-role accounts", () => {
    expect(workspaceHref(user(["host", "instructor"]))).toBe("/instructor-dashboard");
  });
});
