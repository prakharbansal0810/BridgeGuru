// Single source of truth for the product's name and tagline. Every place
// that would otherwise hardcode "BridgeGuru" — page titles, email subject
// lines, aria-labels, generated identifiers like the video-room prefix,
// even test assertions — imports this instead. A future rename is a
// one-line change here, not a grep-and-replace across dozens of files.
//
// Deliberately NOT touched by this constant: internal technical
// identifiers that would be genuinely disruptive to rename after the fact
// — the session cookie name, the database name, environment variable
// names, the GitHub repo/folder name. Those aren't "brand," and renaming
// them is a real migration (breaks existing sessions, needs a DB rename),
// not a find-and-replace. This file is about what a user or a piece of
// copy actually sees.
export const BRAND_NAME = "BridgeGuru";
export const BRAND_TAGLINE = "Think in Partnership";
