import type { Metadata, Viewport } from "next";
import { Geist_Mono, Inter } from "next/font/google";
import { BRAND, PUBLIC_ORIGIN } from "@/copy/brand";
import { HEAD_SCRIPT } from "@/settings/device";
import { Shell } from "@/shell/shell";
import { WalletProvider } from "@/wallet/WalletProvider";
import "./globals.css";

// Inter variable: every weight between its extremes, so the look's 485 and 535 render exactly, and the
// optical-size axis, so headings take the display cut on their own.
const inter = Inter({ subsets: ["latin"], axes: ["opsz"], display: "swap", variable: "--font-inter" });
// For IDs and hashes only.
const geistMono = Geist_Mono({ subsets: ["latin"], display: "swap", variable: "--font-geist-mono" });

export const metadata: Metadata = {
  // Share cards and canonical URLs resolve against the public origin, not the container's own host.
  metadataBase: new URL(PUBLIC_ORIGIN),
  title: BRAND.name,
  description: BRAND.headline,
  applicationName: BRAND.name,
  openGraph: { siteName: BRAND.name, type: "website" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#131313" },
  ],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    // The head script sets the theme, the network and hidden amounts on <html> before first paint.
    <html lang="en" className={`${inter.variable} ${geistMono.variable}`} suppressHydrationWarning>
      <head>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string from our own code, no input */}
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body>
        <WalletProvider>
          <Shell>{children}</Shell>
        </WalletProvider>
      </body>
    </html>
  );
}
