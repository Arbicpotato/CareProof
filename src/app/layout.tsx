import type { Metadata } from "next";
import { Plus_Jakarta_Sans, JetBrains_Mono } from "next/font/google";
import "./globals.css";
import Web3Providers from "@/components/Web3Providers";

const plusJakarta = Plus_Jakarta_Sans({
  subsets: ["latin"],
  variable: "--font-sans",
  display: "swap",
});

const jetbrainsMono = JetBrains_Mono({
  subsets: ["latin"],
  variable: "--font-mono",
  display: "swap",
});

export const metadata: Metadata = {
  title: "MediTrust — Verified Medical Crowdfunding & Clinical Escrow",
  description:
    "Institutional-grade medical crowdfunding powered by AI document verification, milestone-locked smart contract escrow, and real-time hospital settlement.",
  keywords: ["hospital", "healthcare", "medical", "crowdfunding", "escrow", "blockchain"],
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className={`${plusJakarta.variable} ${jetbrainsMono.variable} h-full antialiased scroll-smooth`}
    >
      <body className="min-h-full flex flex-col font-sans bg-[#F8FAFC] text-[#0F172A] selection:bg-[#0F766E]/15 selection:text-[#0F766E]">
        <Web3Providers>
          {children}
        </Web3Providers>
      </body>
    </html>
  );
}
