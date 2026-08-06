import { AppShell } from "@/components/AppShell";

// Every route in this group gets the rail nav + mobile drawer. join-class
// (outside this group — a chrome-free, full-viewport video page, matching
// join-class.html's own layout override) deliberately does not.
export default function ShellLayout({ children }: { children: React.ReactNode }) {
  return <AppShell>{children}</AppShell>;
}
