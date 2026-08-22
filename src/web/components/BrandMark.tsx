import type { CSSProperties } from "react";
import Image from "next/image";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";

// The approved lockup is rendered as SVG rather than reassembled from an
// icon and live text. Light and dark files share the same viewBox and paths;
// only their palette differs, so switching theme cannot move the mark.
export function BrandMark({ size }: { size: number }) {
  const style = { "--brand-logo-height": `${size}px` } as CSSProperties;

  return (
    <span className="brand-lockup" style={style} aria-label={`${BRAND_NAME} — ${BRAND_TAGLINE}`}>
      <Image className="brand-logo brand-logo-light" src="/brand/bridgeguru-logo-light.svg" width={1670} height={428} alt="" priority />
      <Image className="brand-logo brand-logo-dark" src="/brand/bridgeguru-logo-dark.svg" width={1670} height={428} alt="" priority />
    </span>
  );
}
