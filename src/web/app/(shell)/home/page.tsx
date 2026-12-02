"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { RoleNotice } from "@/components/RoleNotice";
import { SuitIcon, isRedSuit } from "@/components/SuitIcon";
import { api, type DailyLoop } from "@/lib/api";
import { HUBS } from "@/lib/learnerNav";
import { useSession } from "@/lib/session";

function greeting(): string {
  const hour = new Date().getHours();
  if (hour < 5) return "Late night";
  if (hour < 12) return "Good morning";
  if (hour < 18) return "Good afternoon";
  return "Good evening";
}

export default function HomePage() {
  const router = useRouter();
  const { user, hasRole, isSignedIn, loading } = useSession();
  const [loop, setLoop] = useState<DailyLoop | null>(null);

  useEffect(() => {
    if (!loading && !isSignedIn) router.replace("/auth");
  }, [isSignedIn, loading, router]);
  useEffect(() => {
    if (hasRole("learner")) api.today().then(setLoop, () => undefined);
  }, [hasRole]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Home" />;

  const first = user?.displayName.trim().split(/\s+/)[0] ?? "";
  const left = loop ? loop.surfaces.filter((s) => !s.doneToday).length : 0;

  return (
    <div className="lx-home">
      <div className="lx-greet">
        <h1>{greeting()}{first ? `, ${first}` : ""}</h1>
        {loop && (
          <p className="lx-chips">
            <Link className="lx-chip" href="/today">{loop.loopComplete ? "Today is done" : `Today: ${left} left`}</Link>
            {loop.loopStreak > 0 && <span className="lx-chip">{loop.loopStreak} day streak</span>}
          </p>
        )}
      </div>
      <div className="lx-deal">
        {HUBS.map((hub) => (
          <Link key={hub.key} className={`lx-card${isRedSuit(hub.suit) ? " is-red" : ""}`} href={hub.href} data-hub={hub.key}>
            <span className="lx-corner lx-corner-tl"><b>A</b><SuitIcon suit={hub.suit} /></span>
            <SuitIcon suit={hub.suit} className="lx-card-pip" />
            <span className="lx-card-title">{hub.title}</span>
            <span className="lx-card-line">{hub.line}</span>
            <span className="lx-corner lx-corner-br"><b>A</b><SuitIcon suit={hub.suit} /></span>
          </Link>
        ))}
      </div>
    </div>
  );
}
