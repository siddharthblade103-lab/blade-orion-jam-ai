import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "Blade Orion Jam AI — Study together, one topic at a time",
  description:
    "An early pilot exploring calmer, focused study rooms. Bring one doubt. Leave with a clearer topic.",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
