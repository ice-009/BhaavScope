import type { Metadata, Viewport } from "next";
import { AuthProvider } from "@/components/AuthProvider";
import { ThemeController } from "@/terminal/ThemeController";
import { THEME_BOOT_SCRIPT } from "@/terminal/themeBoot";
import "./globals.css";
import "@/terminal/kit/kit.css";

export const metadata: Metadata = {
  title: "BhaavScope | NSE Stock Screener and Futures Backtesting",
  description: "Screen NSE stocks, inspect charts and backtest stock futures strategies against NIFTY with Indian trading costs. Self-hosted research terminal.",
  // Added to the iPad / iPhone Home Screen it opens full-screen, like an app.
  appleWebApp: { capable: true, title: "BhaavScope", statusBarStyle: "black" },
};

// iPad / Mac: browser chrome in the frame colour (--bg-2) of the OS's theme, and lay
// out under the home indicator (the dock pads itself).
export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#e0e3eb" },
    { media: "(prefers-color-scheme: dark)", color: "#2a2e39" },
  ],
  colorScheme: "dark light",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // data-theme: dark until the boot script below (themeBoot.ts) sets the saved or the
    // OS theme, before first paint. It changes <html>'s attributes ahead of hydration,
    // hence suppressHydrationWarning (it covers this element's attributes only).
    <html
      lang="en"
      className="h-full antialiased"
      data-scroll-behavior="smooth"
      data-theme="dark"
      data-theme-choice="system"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_BOOT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeController />
        <AuthProvider>
          {children}
        </AuthProvider>
      </body>
    </html>
  );
}
