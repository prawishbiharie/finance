import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import { ThemeProvider } from "next-themes";

import { ConnectionErrors } from "@/components/layout/connection-errors";
import { ServiceWorker } from "@/components/layout/service-worker";
import { sidebarScript } from "@/components/layout/sidebar-script";
import { TooltipProvider } from "@/components/ui/popover";
import { ToastProvider } from "@/components/ui/toast";
import { siteConfig } from "@/config/site";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: { default: siteConfig.name, template: `%s · ${siteConfig.name}` },
  description: siteConfig.description,
  // Added to an iPhone's home screen it opens without the browser around it.
  appleWebApp: { capable: true, title: siteConfig.name },
};

/** The browser's or installed app's title bar, in the page's own background colour. */
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f7f4f0" },
    { media: "(prefers-color-scheme: dark)", color: "#141211" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}
    >
      <head>
        {/* Folds the sidebar before the first paint when that was the last choice. */}
        <script dangerouslySetInnerHTML={{ __html: sidebarScript }} />
      </head>
      <body className="min-h-full">
        <ThemeProvider attribute="class" defaultTheme="system" enableSystem>
          <div id="app-root" className="flex min-h-full flex-col">
            <ToastProvider>
              <ConnectionErrors />
              <TooltipProvider>{children}</TooltipProvider>
            </ToastProvider>
          </div>
        </ThemeProvider>
        <ServiceWorker />
      </body>
    </html>
  );
}
