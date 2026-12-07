import type { Metadata } from "next";
import type { ReactNode } from "react";
import localFont from "next/font/local";
import "./globals.css";

// Fonts are self-hosted (files in ./fonts, sourced from Fontsource) so the build
// never depends on reaching fonts.googleapis.com at build or runtime.
const plusJakarta = localFont({
  src: [
    {
      path: "./fonts/plus-jakarta-sans-latin-wght-normal.woff2",
      weight: "200 800",
      style: "normal",
    },
    {
      path: "./fonts/plus-jakarta-sans-latin-ext-wght-normal.woff2",
      weight: "200 800",
      style: "normal",
    },
  ],
  variable: "--font-jakarta",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "sans-serif"],
});

const inter = localFont({
  src: [
    {
      path: "./fonts/inter-latin-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
    {
      path: "./fonts/inter-latin-ext-wght-normal.woff2",
      weight: "100 900",
      style: "normal",
    },
  ],
  variable: "--font-inter",
  display: "swap",
  fallback: ["system-ui", "-apple-system", "sans-serif"],
});

export const metadata: Metadata = {
  title: "EXIMERA Supply Chain | Üretici & Ürün Tedarikçi Portalı",
  description:
    "EXIMERA Supply Chain kapalı devre kurumsal üretici yönetim sistemi. Tek Tedarikçi – Tek Fatura – Tek Muhatap – Tek Sorumluluk.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="tr" className={`${plusJakarta.variable} ${inter.variable}`}>
      <body className="font-sans bg-[#F5F7FA] text-[#172033] antialiased selection:bg-[#1F5EFF]/15 selection:text-[#0B1F3A]">
        {children}
      </body>
    </html>
  );
}
