import { redirect } from "next/navigation";

// The class dashboard merged into the Students screen (the old cockpit). This
// route is kept only so existing links / bookmarks land somewhere sensible.
export default function ClassPage() {
  redirect("/instructor-cockpit");
}
