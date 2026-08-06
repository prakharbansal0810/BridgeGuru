// Ported from nav.js's logoSVG().
export function Logo({ className }: { className?: string }) {
  return (
    <svg
      className={className}
      width="26"
      height="20"
      viewBox="0 0 32 24"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      aria-hidden="true"
    >
      <path d="M4 17 V10 A12 12 0 0 1 28 10 V17" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <line x1="4" y1="17" x2="4" y2="21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <line x1="28" y1="17" x2="28" y2="21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
      <line x1="1" y1="21" x2="31" y2="21" stroke="currentColor" strokeWidth="3" strokeLinecap="round" />
    </svg>
  );
}
