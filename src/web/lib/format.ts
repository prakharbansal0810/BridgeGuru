// Pure formatting/date helpers — ported verbatim from
// src/frontend/screens/shared/data.js (unchanged logic, just typed).
// `esc()` isn't ported: React escapes text content by default, so it has
// no equivalent need here.

import type { Region } from "./api/types";

export const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;
export const ORDER = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"] as const;
export const LEVEL: Record<string, string> = {
  beginner: "Beginners",
  improver: "Improvers",
  competitive: "Competitive",
};

export function money(regions: Record<string, Region>, regionCode: string, n: number): string {
  const r = regions[regionCode];
  if (!r) return String(n);
  const val = regionCode === "IN" ? Math.round(n).toLocaleString("en-IN") : String(Math.round(n));
  return r.sym.length > 2 ? `${r.sym} ${val}` : `${r.sym}${val}`;
}

export function fmtHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  const ap = hh < 12 ? "am" : "pm";
  let h12 = hh % 12;
  if (h12 === 0) h12 = 12;
  return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + ap;
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "";
  const d = new Date(iso.slice(0, 10) + "T00:00:00");
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function isoFromDate(d: Date): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const dd = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${dd}`;
}

export function addDaysISO(iso: string, days: number): string {
  const d = new Date(iso + "T00:00:00");
  d.setDate(d.getDate() + days);
  return isoFromDate(d);
}

export function todayISO(): string {
  return isoFromDate(new Date());
}

/** Deterministic hue from a name — used for avatar background color. */
export function hue(name: string): number {
  let h = 0;
  for (let i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) % 360;
  return h;
}
