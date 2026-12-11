import type { Metadata } from "next";
import { Fraunces, Inter, JetBrains_Mono } from "next/font/google";
import { BridgeProvider } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";
import { CardZoom } from "@/components/CardZoom";
import "./globals.css";
import "./learner.css";

// Self-hosted via next/font: no external request at runtime, no layout
// shift, works offline. Inter for body text (a genuinely crisper, more
// deliberate face than the system-UI stack we started from); JetBrains
// Mono for the numerals/labels/prices that already lean on a mono face
// throughout the design system (tabular figures, .lab, .mono, .num).
const inter = Inter({
  variable: "--font-sans",
  subsets: ["latin"],
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  variable: "--font-mono",
  subsets: ["latin"],
  display: "swap",
});

// Display face for the learner app: titles on Home, the rooms and each page.
const fraunces = Fraunces({
  variable: "--font-display",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: BRAND_NAME,
  description: "Get better at Bridge. Find your weaknesses. Practise what matters. Play smarter.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable} ${fraunces.variable}`}>
      <body>
        <BridgeProvider>{children}</BridgeProvider>
        {/* Click any card on any screen to see it enlarged. */}
        <CardZoom />
      </body>
    </html>
  );
}
