import type { Metadata } from "next";
import { Fraunces, Source_Sans_3 } from "next/font/google";
import "./globals.css";

const fraunces = Fraunces({
  subsets: ["latin"],
  variable: "--font-fraunces",
  display: "swap",
});

const sourceSans = Source_Sans_3({
  subsets: ["latin"],
  variable: "--font-source-sans",
  display: "swap",
});

export const metadata: Metadata = {
  title: "Study Forge — AI study notes from your problem sets",
  description:
    "Upload a problem-set PDF, review the extracted questions, and get step-by-step worked solutions and study notes — exportable as PDF, handwritten-style PDF, Markdown, or DOCX. Every output is clearly labeled as an AI-generated study aid.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body
        className={`${fraunces.variable} ${sourceSans.variable} min-h-screen bg-paper font-sans text-ink-900 antialiased`}
      >
        {children}
      </body>
    </html>
  );
}
