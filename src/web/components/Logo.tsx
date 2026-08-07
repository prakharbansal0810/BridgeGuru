import Image from "next/image";

// The BridgeGuru mark — the four-suit icon crop of the real brand artwork
// (public/brand/, sourced from BridgeGuruLogo.png; see also
// bridgeguru-logo.png for the icon+wordmark lockup and
// bridgeguru-logo-full.png for the full artwork with tagline). Replaced the
// earlier placeholder inline SVG (a plain arch/bridge glyph) once real
// brand artwork existed. Rendered next to the "Bridge<i>Guru</i>" text
// (AppShell.tsx's .bname), not baked into one image, so the wordmark stays
// crisp at any size and themeable via CSS rather than fixed pixels in a
// raster file.
//
// Fixed white plate behind the icon, not a theme variable: the club/spade
// quadrants' background is near-black (#111), which is close enough to the
// dark theme's page background (#141110) that it visually disappeared —
// only the heart/diamond (red) quadrants were visible. The artwork's own
// background is white, so a small white card behind it is the correct fix
// (not a workaround): it's how the mark was actually designed to sit,
// invisible in light mode (blends with the paper background) and giving
// consistent contrast for all four quadrants in dark mode.
export function Logo({ className, size = 28 }: { className?: string; size?: number }) {
  const pad = Math.round(size * 0.12);
  return (
    <span
      className={className}
      style={{
        display: "inline-flex",
        background: "#fff",
        borderRadius: Math.round(size * 0.18),
        padding: pad,
        lineHeight: 0,
      }}
    >
      <Image
        src="/brand/bridgeguru-icon.png"
        alt="BridgeGuru"
        width={size}
        height={size}
        style={{ width: size, height: size, objectFit: "contain" }}
        priority
      />
    </span>
  );
}
