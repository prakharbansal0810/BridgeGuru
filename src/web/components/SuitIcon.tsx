import type { Suit } from "@/lib/learnerNav";

// Plain filled suit shapes, coloured by the surrounding text colour. The
// logo's own tiles are artwork; these are small, sharp and easy to scale.
const SHAPES: Record<Suit, React.ReactNode> = {
  S: <path d="M12 1.5C9.4 6.6 3.5 8.9 3.5 14.2a4.3 4.3 0 0 0 7.3 3c-.1 2.1-.9 3.9-2.6 5.3h7.6c-1.700-1.400-2.500-3.200-2.600-5.300a4.300 4.300 0 0 0 7.300-3C20.500 8.900 14.600 6.600 12 1.500z" />,
  H: <path d="M12 22.500C6.600 18.200 2.500 14.600 2.500 9.800A5.300 5.300 0 0 1 12 6.700a5.300 5.300 0 0 1 9.500 3.100c0 4.800-4.100 8.400-9.500 12.700z" />,
  D: <path d="M12 1.500 20 12l-8 10.500L4 12z" />,
  C: (
    <>
      <circle cx="12" cy="7.300" r="4.600" />
      <circle cx="6.200" cy="14.600" r="4.600" />
      <circle cx="17.800" cy="14.600" r="4.600" />
      <path d="M12 11c.1 4.200-.8 7.600-2.900 11.500h5.800C12.800 18.600 11.900 15.200 12 11z" />
    </>
  ),
};

export const isRedSuit = (suit: Suit) => suit === "H" || suit === "D";

export function SuitIcon({ suit, className }: { suit: Suit; className?: string }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill="currentColor" aria-hidden focusable="false">
      {SHAPES[suit]}
    </svg>
  );
}
