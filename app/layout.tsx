import type { Metadata } from "next";
import { Funnel_Display, Funnel_Sans, DM_Mono } from "next/font/google";
import "./globals.css";
import { cn } from "@/lib/utils";
import { Providers } from "@/components/Providers";

/**
 * The dealt type pairing (docs/design-system.md): Funnel Display for
 * headings, Funnel Sans for text, DM Mono for figures and codes.
 *
 * Fonts are self-hosted rather than pulled from fonts.googleapis.com.
 * next/font downloads the files at build time and serves them from this
 * origin, so no request reaches Google from a visitor's browser:
 *  - Privacy. A third-party request reveals every visitor's IP address and
 *    the page they are on. On a healthcare app the URL alone can be sensitive.
 *  - CSP. font-src and style-src can stay at 'self'.
 */
const display = Funnel_Display({ subsets: ["latin"], display: "swap", variable: "--font-funnel-display" });
const sans = Funnel_Sans({ subsets: ["latin"], display: "swap", variable: "--font-funnel-sans" });
const mono = DM_Mono({ subsets: ["latin"], weight: ["400", "500"], display: "swap", variable: "--font-dm-mono" });

export const metadata: Metadata = {
  title: "CareQueue",
  description: "Healthcare appointment scheduling platform",
};

/**
 * Required by the nonce-based Content-Security-Policy in proxy.ts.
 *
 * Next.js stamps the per-request nonce onto its script tags while
 * server-rendering. A statically prerendered page is built once, before
 * any request exists, so its scripts carry no nonce — and a strict
 * script-src would block every one of them at runtime.
 *
 * Every page here is either behind authentication or renders a client
 * component that fetches on mount, so none of them gained much from being
 * prerendered.
 */
export const dynamic = "force-dynamic";

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  // data-scroll-behavior: globals.css scrolls smoothly; this tells Next to
  // jump instantly on a change of page and keep smooth scrolling for links
  // to a place on the same page.
  return (
    <html lang="en" data-scroll-behavior="smooth" className={cn("font-sans", display.variable, sans.variable, mono.variable)}>
      <body>
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
