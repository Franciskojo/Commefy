import type { Metadata, Viewport } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import { getMongoClient } from "@/lib/db/client";
import { SweetAlertProvider } from "@/components/ui/sweet-alert";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export const metadata: Metadata = {
  title: {
    default: "Commefy — Sovereign Multi-Tenant Commerce SaaS Engine",
    template: "%s | Commefy",
  },
  description:
    "Enterprise sovereign multi-tenant e-commerce platform with strict tenant isolation, server-authoritative checkout quotes, atomic inventory locking, and unified payment rails.",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "any" },
    ],
    shortcut: "/favicon.ico",
    apple: "/commefy-icon.svg",
  },
};

export default async function RootLayout({ children }: LayoutProps<"/">) {
  // Ensure MongoDB connection status is checked and logged even if the dev server wasn't restarted
  await getMongoClient().catch(() => {});

  return (
    <html
      lang="en"
      data-scroll-behavior="smooth"
      suppressHydrationWarning
      className={`${geistSans.variable} ${geistMono.variable} h-full antialiased scroll-smooth`}
    >
      <body suppressHydrationWarning className="min-h-full flex flex-col">
        <SweetAlertProvider>{children}</SweetAlertProvider>
      </body>
    </html>
  );
}
