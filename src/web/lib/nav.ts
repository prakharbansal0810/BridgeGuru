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
      ["/daily", "Deal of the day"],
      ["/foundations", "Learn Bridge"],
      ["/find-instructor", "Find an instructor"],
      ["/find-partner", "Find a partner"],
      ["/register", "Register"],
    ],
  },
  learner: {
    label: "Learner · registered",
    items: [
      ["/learner-dashboard", "Home"],
      ["/today", "Your day"],
      ["/daily", "Deal of the day"],
      ["/foundations", "Bridge foundations"],
      ["/curriculum", "Curriculum"],
      ["/my-lessons", "My lessons"],
      ["/progress", "My progress"],
      ["/improve", "My game"],
      ["/bidding-practice", "Bidding practice"],
      ["/bidding-practice/auction", "Auction drills"],
      ["/defence", "Defence trainer"],
      ["/counting", "Counting trainer"],
      ["/rush", "Rush"],
      ["/analyse", "Analyse a hand"],
      ["/puzzles", "Puzzles"],
      ["/partnership", "My partnership"],
      ["/find-instructor", "Find an instructor"],
      ["/find-partner", "Find a partner"],
      ["/learner-quiz", "Find my level"],
      ["/messages", "Messages"],
    ],
  },
  child: {
    label: "Child account",
    items: [
      ["/learner-dashboard", "Home"],
      ["/today", "Your day"],
      ["/daily", "Deal of the day"],
      ["/foundations", "Bridge foundations"],
      ["/curriculum", "Curriculum"],
      ["/my-lessons", "My lessons"],
      ["/progress", "My progress"],
      ["/improve", "My game"],
      ["/bidding-practice", "Bidding practice"],
      ["/bidding-practice/auction", "Auction drills"],
      ["/defence", "Defence trainer"],
      ["/counting", "Counting trainer"],
      ["/rush", "Rush"],
      ["/puzzles", "Puzzles"],
      ["/partnership", "My partnership"],
      ["/find-instructor", "Find an instructor"],
      ["/learner-quiz", "Find my level"],
    ],
  },
  instructor: {
    label: "Instructor",
    items: [
      ["/instructor-dashboard", "Bookings"],
      ["/instructor-cockpit", "Teaching cockpit"],
      ["/class", "Class"],
      ["/analyse", "Analyse a hand"],
      ["/puzzles", "Puzzles"],
      ["/instructor-lessons", "Lesson builder"],
      ["/animation-studio", "Animation studio"],
      ["/instructor-profile", "My profile"],
      // Not linked in the legacy nav table either (page existed, no way to
      // reach it but typing the URL) — added here since an unreachable
      // earnings page isn't a faithful port so much as a carried-over gap.
      ["/instructor-earnings", "Earnings"],
      ["/messages", "Messages"],
    ],
  },
  seeker: {
    label: "Seeker · registered",
    items: [
      ["/seeker-dashboard", "Home"],
      ["/find-partner", "Find a partner"],
      ["/messages", "Messages"],
    ],
  },
  host: {
    label: "Host",
    items: [
      ["/host-dashboard", "Bookings"],
      ["/host-profile", "My profile"],
      ["/host-earnings", "Earnings"],
      ["/messages", "Messages"],
    ],
  },
  admin: {
    label: "Admin",
    items: [
      ["/admin", "Verification queue"],
      ["/admin/content-review", "Content review"],
      ["/admin/analytics", "Analytics"],
      ["/admin/reports", "Reports"],
      ["/admin/regions", "Countries & regions"],
      ["/admin/users", "Manage accounts"],
    ],
  },
};
