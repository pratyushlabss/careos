import type { Metadata, Viewport } from "next";
import "./fonts.css";
import "./globals.css";
import { THEME_BOOT } from "@/lib/themeBoot";
import { ServiceWorker } from "@/components/layout/ServiceWorker";

/** The server that holds the data: connecting early saves a round trip on the first request. */
const API = process.env.NEXT_PUBLIC_USE_SAMPLE_DATA === "true" ? "" : process.env.NEXT_PUBLIC_API_URL;

export const metadata: Metadata = {
  title: { default: "MyCareOS: lab reports explained", template: "%s · MyCareOS" },
  description: "Upload lab reports, see how each result changes over time, and share one clear page with your doctor.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#5b3a8c" },
    { media: "(prefers-color-scheme: dark)", color: "#17111f" },
  ], width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN" data-theme="system" suppressHydrationWarning>
      <head>
        <link rel="preload" href="/fonts/anek-latin-latin.woff2" as="font" type="font/woff2" crossOrigin="anonymous" />
        {API ? <link rel="preconnect" href={API} crossOrigin="anonymous" /> : null}
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT }} />
      </head>
      <body className="antialiased">
        {children}
        <ServiceWorker />
      </body>
    </html>
  );
}
