import type { Metadata, Viewport } from "next";
import "@fontsource-variable/anek-latin";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "MyCareOS", template: "%s · MyCareOS" },
  description: "Upload your lab reports. MyCareOS lines up every result, shows what moved, and explains it in plain words. It does not diagnose.",
  manifest: "/manifest.webmanifest",
  icons: { icon: "/icon.svg", apple: "/icon-192.png" },
  referrer: "no-referrer",
};

export const viewport: Viewport = { themeColor: "#5b3a8c", width: "device-width", initialScale: 1, viewportFit: "cover" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-IN">
      <body className="antialiased">{children}</body>
    </html>
  );
}
