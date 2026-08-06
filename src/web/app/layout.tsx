import type { Metadata } from "next";
import { Inter, JetBrains_Mono } from "next/font/google";
import { AppShell } from "@/components/AppShell";
import { BridgeProvider } from "@/lib/session";
import "./globals.css";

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

export const metadata: Metadata = {
  title: "BridgeOS",
  description: "Find a bridge instructor or partner, book, learn, play.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" className={`${inter.variable} ${jetbrainsMono.variable}`}>
      <body>
        <BridgeProvider>
          <AppShell>{children}</AppShell>
        </BridgeProvider>
      </body>
    </html>
  );
}
