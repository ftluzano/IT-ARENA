import type { Metadata } from "next";
import { ClerkProvider } from "@clerk/nextjs";
import { ThemeProvider } from "@/components/ThemeProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "DevArena — Classroom coding arena",
  description: "A multiplayer web development arena for BSIT classrooms.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body><ClerkProvider><ThemeProvider>{children}</ThemeProvider></ClerkProvider></body>
    </html>
  );
}
