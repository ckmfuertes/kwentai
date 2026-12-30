import type { Metadata, Viewport } from "next";
import { Suspense } from "react";
import { Be_Vietnam_Pro } from "next/font/google";
import { AppFooter } from "@/components/app-footer";
import { AppHeader } from "@/components/app-header";
import { BrandMark } from "@/components/brand-mark";
import "./globals.css";

const beVietnamPro = Be_Vietnam_Pro({
  subsets: ["latin"],
  weight: ["400", "500", "600", "700"],
  variable: "--font-be-vietnam-pro",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "KwentAI",
    template: "%s | KwentAI",
  },
  description:
    "Snap a receipt, tap who shared what, and send everyone their exact share with VAT, service charges, and payment tracking handled.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "KwentAI",
  },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "32x32" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: "/icons/icon-192.png",
  },
};

export const viewport: Viewport = {
  themeColor: "#0B4F44",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${beVietnamPro.variable} h-full`}>
      <body className="flex min-h-dvh flex-col bg-background font-sans text-foreground">
        <Suspense
          fallback={
            <header className="sticky top-0 z-40 border-b border-[rgba(11,79,68,0.08)] bg-background/88 backdrop-blur-md">
              <div className="mx-auto flex h-[62px] w-full max-w-[1120px] items-center justify-between gap-3 px-5">
                <span className="inline-flex shrink-0 items-center gap-2.5 text-[18px] font-bold tracking-[-0.025em] text-foreground">
                  <BrandMark />
                  <span>KwentAI</span>
                </span>
              </div>
            </header>
          }
        >
          <AppHeader />
        </Suspense>
        <main className="flex-1">{children}</main>
        <Suspense fallback={null}>
          <AppFooter />
        </Suspense>
      </body>
    </html>
  );
}
