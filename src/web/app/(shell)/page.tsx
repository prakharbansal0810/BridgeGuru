"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { SuitIcon, isRedSuit } from "@/components/SuitIcon";
import { TableHands } from "@/components/TableHands";
import { LEARN, PLAY } from "@/lib/learnerNav";
import { useSession } from "@/lib/session";
import { workspaceHref } from "@/lib/workspace";

// Two doors, dealt as cards. Suits follow the learner rooms: Learn is hearts,
// Play is spades.
const DOORS = [
  { href: "/learner-quiz", title: "Find my level", suit: LEARN.suit, tilt: "-4deg" },
  { href: "/daily", title: "Play today's deal", suit: PLAY.suit, tilt: "4deg" },
] as const;

export default function Home() {
  const router = useRouter();
  const { user } = useSession();

  useEffect(() => {
    if (user) router.replace(workspaceHref(user));
  }, [user, router]);

  // AppShell owns the session-loading state, so this page is reached only
  // once the public view or the signed-in redirect can be chosen safely.
  if (user) return null;

  return (
    <div className="lx-landing">
      <span className="lx-rim" aria-hidden />
      <TableHands />
      <h1 className="lx-landing-title">Get better at <b>Bridge</b></h1>
      <div className="lx-deal">
        {DOORS.map((door, n) => (
          <Link
            key={door.href}
            className={`lx-card${isRedSuit(door.suit) ? " is-red" : ""}`}
            href={door.href}
            style={{ ["--tilt" as string]: door.tilt, ["--n" as string]: n }}
          >
            <span className="lx-corner lx-corner-tl"><b>A</b><SuitIcon suit={door.suit} /></span>
            <SuitIcon suit={door.suit} className="lx-card-pip" />
            <span className="lx-card-title">{door.title}</span>
            <span className="lx-corner lx-corner-br"><b>A</b><SuitIcon suit={door.suit} /></span>
          </Link>
        ))}
      </div>
    </div>
  );
}
