import type { Metadata } from "next";
import { Caveat, Nunito } from "next/font/google";
import { Analytics } from "@vercel/analytics/next";

import "./globals.css";

const nunito = Nunito({
  variable: "--font-nunito",
  subsets: ["latin"],
  display: "swap",
});

const caveat = Caveat({
  variable: "--font-caveat",
  subsets: ["latin"],
  display: "swap",
});

export const metadata: Metadata = {
  title: "snakecheck",
  description:
    "Check a Battlesnake for common bugs with a live board and the same scenarios as the snakecheck CLI.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className={`${nunito.variable} ${caveat.variable}`}>
        {children}
        <Analytics />
      </body>
    </html>
  );
}
