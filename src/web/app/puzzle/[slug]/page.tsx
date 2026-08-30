"use client";

import Link from "next/link";
import { use } from "react";
import { PuzzleSolver } from "../_solver";
import { BRAND_NAME } from "@/lib/brand";

// Public, chrome-free (outside the (shell) route group): anyone with the
// link can try the puzzle without an account.
export default function PuzzlePage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <div className="puz-page">
      <header className="puz-page-head">
        <Link href="/" className="puz-brand">{BRAND_NAME}</Link>
        <span className="puz-page-tag">Bridge puzzle</span>
      </header>
      <main className="puz-page-main">
        <PuzzleSolver slug={slug} />
        <p className="puz-cta">
          <Link href="/register/learner">Make your own</Link> · <Link href="/daily">Play today&rsquo;s deal</Link>
        </p>
      </main>
    </div>
  );
}
