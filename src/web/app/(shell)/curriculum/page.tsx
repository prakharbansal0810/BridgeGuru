import { redirect } from "next/navigation";

// Renamed to /review (Sep 2026 — the feature is "Daily review", not "Curriculum").
// Kept as a redirect for old links and bookmarks.
export default function CurriculumRedirect() {
  redirect("/review");
}
