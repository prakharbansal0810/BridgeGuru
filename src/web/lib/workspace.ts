import type { PublicUser } from "./api";

/**
 * The first useful screen for a signed-in account. Keep this order aligned
 * with AppShell's primary-role selection so the destination and navigation
 * describe the same active workspace for multi-role accounts.
 */
export function workspaceHref(user: PublicUser): string {
  if (user.guardian) return "/learner-dashboard";
  if (user.roles.includes("learner")) return "/learner-dashboard";
  if (user.roles.includes("seeker")) return "/seeker-dashboard";
  if (user.roles.includes("instructor")) return "/instructor-dashboard";
  if (user.roles.includes("host")) return "/host-dashboard";
  if (user.roles.includes("admin")) return "/admin";
  return "/";
}
