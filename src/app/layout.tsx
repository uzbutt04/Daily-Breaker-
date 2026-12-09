import type { Metadata, Viewport } from "next";
import "./globals.css";
import AppProvider from "@/components/AppProvider";
import { Header, Tape } from "@/components/Header";

export const metadata: Metadata = {
  title: "Daily Breaker · Crypto futures signals",
  description: "Daily Break signals with entry, stop and two targets, on a live chart. Use them on any exchange.",
};

export const viewport: Viewport = { themeColor: "#06070C", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
        {/* eslint-disable-next-line @next/next/no-page-custom-font */}
        <link href="https://fonts.googleapis.com/css2?family=Space+Grotesk:wght@500;600;700&family=Inter:wght@400;500;600;700&family=JetBrains+Mono:wght@400;600&display=swap" rel="stylesheet" />
      </head>
      <body>
        <AppProvider>
          <Tape />
          <Header />
          <main className="page">{children}</main>
        </AppProvider>
      </body>
    </html>
  );
}
