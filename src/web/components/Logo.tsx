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
export function Logo({ className, size = 28 }: { className?: string; size?: number }) {
  return (
    <Image
      src="/brand/bridgeguru-icon.png"
      alt="BridgeGuru"
      width={size}
      height={size}
      className={className}
      style={{ width: size, height: size, objectFit: "contain" }}
      priority
    />
  );
}
