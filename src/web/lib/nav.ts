// Shared left-rail nav, per role — ported from shared/data.js's NAV table.
// Hrefs are Next.js routes (no .html); one-to-one with the legacy filenames
// minus the extension so the mapping stays obvious while screens are ported
// batch by batch.

export type NavRoleKey = "visitor" | "learner" | "child" | "instructor" | "seeker" | "host" | "admin";

export interface NavDef {
  label: string;
  items: [href: string, label: string][];
}

export const NAV: Record<NavRoleKey, NavDef> = {
  visitor: {
    label: "Visitor",
    items: [
      ["/auth", "Log in"],
      ["/", "Home"],
      ["/find-instructor", "Find an instructor"],
      ["/find-partner", "Find a partner"],
      ["/register", "Register"],
    ],
  },
  learner: {
    label: "Learner · registered",
    items: [
      ["/learner-dashboard", "Home"],
      ["/find-instructor", "Find an instructor"],
      ["/find-partner", "Find a partner"],
    ],
  },
  child: {
    label: "Child account",
    items: [
      ["/learner-dashboard", "Home"],
      ["/find-instructor", "Find an instructor"],
    ],
  },
  instructor: {
    label: "Instructor",
    items: [
      ["/instructor-dashboard", "Bookings"],
      ["/instructor-profile", "My profile"],
    ],
  },
  seeker: {
    label: "Seeker · registered",
    items: [
      ["/seeker-dashboard", "Home"],
      ["/find-partner", "Find a partner"],
    ],
  },
  host: {
    label: "Host",
    items: [
      ["/host-dashboard", "Bookings"],
      ["/host-profile", "My profile"],
    ],
  },
  admin: {
    label: "Admin",
    items: [
      ["/admin", "Verification queue"],
      ["/admin/regions", "Countries & regions"],
    ],
  },
};
