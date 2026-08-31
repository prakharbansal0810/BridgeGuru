// Shared left-rail nav, per role. Each role's destinations are grouped into
// sections that mirror the learning loop — Learn → Practise → With a coach →
// Partnership → Progress — so the rail reads as the loop, not a flat list.
// A section with no `label` is an un-headed anchor block at the top.

export type NavRoleKey = "visitor" | "learner" | "child" | "instructor" | "seeker" | "host" | "admin";

export interface NavSection {
  /** Omit for the top anchor block (Today / Home, Overview / Students, …). */
  label?: string;
  items: [href: string, label: string][];
}

export interface NavDef {
  /** Role name — shown in the "Switch role" list, not as a rail header. */
  label: string;
  sections: NavSection[];
}

export const NAV: Record<NavRoleKey, NavDef> = {
  visitor: {
    label: "Visitor",
    sections: [
      {
        items: [
          ["/auth", "Sign in"],
          ["/", "Home"],
          ["/daily", "Deal of the day"],
          ["/foundations", "Learn Bridge"],
          ["/find-instructor", "Find an instructor"],
          ["/find-partner", "Find a partner"],
        ],
      },
    ],
  },
  learner: {
    label: "Learner · registered",
    sections: [
      { items: [["/today", "Today"], ["/learner-dashboard", "Home"]] },
      {
        label: "Learn",
        items: [
          ["/foundations", "Foundations"],
          ["/curriculum", "Daily review"],
          ["/learner-quiz", "Find my level"],
        ],
      },
      {
        label: "Practise",
        items: [
          ["/daily", "Deal of the day"],
          ["/bidding-practice", "Bidding"],
          ["/defence", "Defence"],
          ["/counting", "Counting drill"],
          ["/rush", "Speed drill"],
          ["/analyse", "Analyse a deal"],
        ],
      },
      {
        label: "With a coach",
        items: [["/my-lessons", "My lessons"], ["/find-instructor", "Find an instructor"]],
      },
      {
        label: "Partnership",
        items: [["/partnership", "My partnership"], ["/find-partner", "Find a partner"]],
      },
      {
        label: "Progress",
        items: [["/progress", "My progress"], ["/improve", "Weak spots"]],
      },
      { items: [["/messages", "Messages"]] },
    ],
  },
  child: {
    label: "Child account",
    sections: [
      { items: [["/today", "Today"], ["/learner-dashboard", "Home"]] },
      {
        label: "Learn",
        items: [
          ["/foundations", "Foundations"],
          ["/curriculum", "Daily review"],
          ["/learner-quiz", "Find my level"],
        ],
      },
      {
        label: "Practise",
        items: [
          ["/daily", "Deal of the day"],
          ["/bidding-practice", "Bidding"],
          ["/defence", "Defence"],
          ["/counting", "Counting drill"],
          ["/rush", "Speed drill"],
        ],
      },
      {
        label: "With a coach",
        items: [["/my-lessons", "My lessons"], ["/find-instructor", "Find an instructor"]],
      },
      { label: "Partnership", items: [["/partnership", "My partnership"]] },
      { label: "Progress", items: [["/progress", "My progress"], ["/improve", "Weak spots"]] },
    ],
  },
  instructor: {
    label: "Instructor",
    sections: [
      { items: [["/instructor-dashboard", "Overview"], ["/instructor-cockpit", "Students"]] },
      {
        label: "Build",
        items: [
          ["/instructor-lessons", "Lesson builder"],
          ["/animation-studio", "Deal walkthroughs"],
          ["/analyse", "Analyse a deal"],
        ],
      },
      {
        label: "Account",
        items: [["/instructor-earnings", "Earnings"], ["/instructor-profile", "My profile"]],
      },
      { items: [["/messages", "Messages"]] },
    ],
  },
  seeker: {
    label: "Seeker · registered",
    sections: [
      {
        items: [
          ["/seeker-dashboard", "Home"],
          ["/find-partner", "Find a partner"],
          ["/messages", "Messages"],
        ],
      },
    ],
  },
  host: {
    label: "Host",
    sections: [
      {
        items: [
          ["/host-dashboard", "Bookings"],
          ["/host-profile", "My profile"],
          ["/host-earnings", "Earnings"],
          ["/messages", "Messages"],
        ],
      },
    ],
  },
  admin: {
    label: "Admin",
    sections: [
      {
        items: [
          ["/admin", "Verification queue"],
          ["/admin/content-review", "Content review"],
          ["/admin/analytics", "Analytics"],
          ["/admin/reports", "Reports"],
          ["/admin/regions", "Countries & regions"],
          ["/admin/users", "Manage accounts"],
        ],
      },
    ],
  },
};
