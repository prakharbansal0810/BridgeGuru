"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { CardFan } from "./CardFan";
import { RoleNotice } from "./RoleNotice";
import { SuitIcon, isRedSuit } from "./SuitIcon";
import type { Hub, HubTile } from "@/lib/learnerNav";
import { useSession } from "@/lib/session";

function Tile({ tile }: { tile: HubTile }) {
  return (
    <Link className={`lx-tile${isRedSuit(tile.suit) ? " is-red" : ""}`} href={tile.href}>
      <SuitIcon suit={tile.suit} className="lx-tile-index" />
      <SuitIcon suit={tile.suit} className="lx-tile-pip" />
      <span className="lx-tile-title">{tile.title}</span>
      <span className="lx-tile-line">{tile.line}</span>
    </Link>
  );
}

/** One room (Play or Learn): a wide lead card, then the rest laid out as cards. */
export function HubPage({ hub, feature }: { hub: Hub; feature: string }) {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();

  useEffect(() => {
    if (!loading && !isSignedIn) router.replace("/auth");
  }, [isSignedIn, loading, router]);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature={feature} />;

  return (
    <div className="lx-hub">
      <header className="lx-hub-head">
        <SuitIcon suit={hub.suit} className={`lx-hub-suit${isRedSuit(hub.suit) ? " is-red" : ""}`} />
        <h1>{hub.title}</h1>
      </header>
      <div className={`lx-grid${hub.tiles.length % 4 === 0 ? " is-4" : hub.tiles.length % 3 === 0 ? " is-3" : ""}`}>
        <Link className={`lx-tile lx-lead${isRedSuit(hub.lead.suit) ? " is-red" : ""}`} href={hub.lead.href}>
          <SuitIcon suit={hub.lead.suit} className="lx-tile-index" />
          <span className="lx-tile-title">{hub.lead.title}</span>
          <span className="lx-tile-line">{hub.lead.line}</span>
          <CardFan cards={hub.fan} />
        </Link>
        {hub.tiles.map((tile) => <Tile key={tile.href} tile={tile} />)}
      </div>
    </div>
  );
}
