import type { Metadata } from "next";
import "./globals.css";
import "./screens.css";

export const metadata: Metadata = {
  title: "Digital Voice for Business (local simulation)",
  description: "Local-only simulation of the Digital Voice for Business ordering journey for demos and test practice.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
