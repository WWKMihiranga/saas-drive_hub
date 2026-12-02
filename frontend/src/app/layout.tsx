import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
// Sinhala and Tamil load per unicode-range, so they only download when that script is on screen.
import { Providers } from "@/components/Providers";
import "@fontsource-variable/noto-sans-sinhala";
import "@fontsource-variable/noto-sans-tamil";
import "./globals.css";

/* Latin UI fonts are self-hosted, preloaded and size-adjusted to avoid layout shift */
const inter = localFont({ src: "../fonts/inter-latin-wght-normal.woff2", variable: "--font-inter", weight: "100 900", display: "swap" });
const montserrat = localFont({ src: "../fonts/montserrat-latin-wght-normal.woff2", variable: "--font-montserrat", weight: "100 900", display: "swap" });

export const metadata: Metadata = {
  title: { default: "DriveHub LK - Find your driving school", template: "%s · DriveHub LK" },
  description:
    "Compare DMT-registered driving schools in Sri Lanka, book lessons and track your licence journey in Sinhala, Tamil or English.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#ffffff" },
    { media: "(prefers-color-scheme: dark)", color: "#0e111b" },
  ],
};

/**
 * Runs before first paint: applies the saved theme (no flash), and flags
 * reduced motion / low-end devices so CSS can skip expensive effects, and
 * hides the splash when it already played this session.
 */
const BOOT = `(function(){try{var d=document.documentElement;d.classList.remove('no-js');var p='system',l='en';try{var s=JSON.parse(localStorage.getItem('drivehub-demo-v1')||'{}');p=(s.state&&s.state.theme)||'system';l=(s.state&&s.state.locale)||'en';}catch(e){}var dark=p==='dark'||(p==='system'&&matchMedia('(prefers-color-scheme: dark)').matches);d.setAttribute('data-theme',dark?'drivehub-dark':'drivehub');d.lang=l;var n=navigator,c=n.connection||{};if(matchMedia('(prefers-reduced-motion: reduce)').matches||c.saveData||(n.deviceMemory&&n.deviceMemory<=2))d.classList.add('reduce-motion');try{if(sessionStorage.getItem('dh-splash-seen')==='1')d.classList.add('splash-seen');}catch(e){}}catch(e){}})();`;

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="drivehub" className={`no-js ${inter.variable} ${montserrat.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BOOT }} />
      </head>
      <body className="min-h-dvh">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
