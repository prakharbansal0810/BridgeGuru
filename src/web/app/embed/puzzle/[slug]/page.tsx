"use client";

import { use } from "react";
import { PuzzleSolver } from "../../../puzzle/_solver";

// Minimal iframe embed: just the solver, no header, no links. Drop into any
// page with <iframe src="…/embed/puzzle/SLUG" width="360" height="420">.
export default function PuzzleEmbed({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  return (
    <div className="puz-embed">
      <PuzzleSolver slug={slug} compact />
    </div>
  );
}
