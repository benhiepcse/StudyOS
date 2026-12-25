import type { Metadata, Viewport } from "next";
import { Inter, Plus_Jakarta_Sans } from "next/font/google";
import type { ReactNode } from "react";
import { motionScript } from "@/shared/ui/motion";
import { themeScript } from "@/shared/ui/theme";
import "./globals.css";

const inter = Inter({ subsets: ["latin", "vietnamese"], variable: "--font-inter" });
const jakarta = Plus_Jakarta_Sans({ subsets: ["latin", "vietnamese"], variable: "--font-jakarta" });

export const metadata: Metadata = { title: "StudyOS" };
/** The page reaches under the notch and the home bar (the shell and the sheet keep clear of them), and gets shorter when the
    keyboard opens, so that a sheet stays above it. */
export const viewport: Viewport = { viewportFit: "cover", interactiveWidget: "resizes-content" };

export default function RootLayout({ children }: { children: ReactNode }) {
  // The script sets data-theme and data-motion before React hydrates, hence suppressHydrationWarning.
  return (
    <html lang="vi" className={`${inter.variable} ${jakarta.variable}`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript + motionScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
