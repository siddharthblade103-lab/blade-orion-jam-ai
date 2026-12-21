import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blade Orion Jam AI — Study together, one topic at a time",
  description:
    "Create focused study rooms, share an invite, and work through questions together. Demo mode stores rooms only in this browser.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
