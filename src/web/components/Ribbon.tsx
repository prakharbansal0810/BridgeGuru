// Ported from shared/data.js's ribbonSVG/ribbon/ribbonLegend — the small
// verified/in-review badge shown on instructor and host cards.
import { BRAND_NAME } from "@/lib/brand";

export function RibbonSVG({ ok }: { ok: boolean }) {
  const fill = ok ? "var(--good)" : "var(--warn)";
  return (
    <svg width="16" height="19" viewBox="0 0 20 24" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
      <circle cx="10" cy="8" r="7" fill={fill} />
      <path d="M5 13 L3 22 L10 18 L17 22 L15 13" fill={fill} />
      {ok ? (
        <path
          d="M6.5 8.2 L9 10.6 L13.5 5.8"
          stroke="#fff"
          strokeWidth={1.7}
          fill="none"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      ) : (
        <circle cx="10" cy="8" r="1.6" fill="#fff" />
      )}
    </svg>
  );
}

export function Ribbon({ verificationStatus, credential }: { verificationStatus: string; credential?: string }) {
  const ok = verificationStatus === "verified";
  const title = ok ? credential || "Verified" : "Being checked by a person";
  return (
    <span className="rbadge" title={title} aria-label={ok ? "Verified" : "In review"}>
      <RibbonSVG ok={ok} />
    </span>
  );
}

export function RibbonLegend() {
  return (
    <div className="legend-row">
      <span className="legend-item">
        <RibbonSVG ok />
        <span>Verified &mdash; approved by a {BRAND_NAME} admin</span>
      </span>
      <span className="legend-item">
        <RibbonSVG ok={false} />
        <span>Being checked &mdash; a person is reviewing their application</span>
      </span>
    </div>
  );
}
