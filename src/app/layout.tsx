import type { Metadata, Viewport } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono, Outfit } from "next/font/google";
import "./globals.css";
import BrandShell from "@/components/brand/BrandShell";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const outfit = Outfit({
  subsets: ["latin"],
  variable: "--font-outfit",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "CareProof — Verified Medical Crowdfunding",
  description:
    "Institutional-grade medical crowdfunding powered by AI document verification and milestone tracking.",
  keywords: ["hospital", "healthcare", "medical", "crowdfunding", "ai-audit"],
};

export const viewport: Viewport = {
  themeColor: "#F6F6F4",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${outfit.variable} ${jetbrainsMono.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full flex flex-col font-sans bg-[#F8FAFB] text-[#0E1C31] selection:bg-[#0FA38A]/20 selection:text-[#0E1C31]">
        <BrandShell>{children}</BrandShell>
      </body>
    </html>
  );
}
