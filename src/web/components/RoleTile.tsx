import Link from "next/link";
import { SuitIcon } from "./SuitIcon";
import type { Suit } from "@/lib/learnerNav";

// One of the four suit tiles from the logo, used as a choice. Clubs and
// spades are black, hearts and diamonds red, as in the mark.
export function RoleTile({ href, suit, title, line, fee }: {
  href: string;
  suit: Suit;
  title: string;
  line: string;
  fee?: string;
}) {
  return (
    <Link className={`lx-role${suit === "H" || suit === "D" ? " is-red" : ""}`} href={href}>
      <SuitIcon suit={suit} className="lx-role-suit" />
      <span className="lx-role-foot">
        <span className="lx-role-text">
          <span className="lx-role-name">{title}</span>
          <span className="lx-role-line">{line}</span>
        </span>
        {fee && <span className="lx-role-fee">{fee}</span>}
      </span>
    </Link>
  );
}
