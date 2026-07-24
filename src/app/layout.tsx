import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { SettingsButton } from "@/modules/settings/SettingsButton";

export const metadata: Metadata = {
  title: "PrepDeck — take-home interview replicator",
  description:
    "Practice HackerRank-style frontend take-home challenges in a real in-browser IDE, then get interviewed on your code by an AI interviewer.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en">
      <body className="flex h-screen flex-col overflow-hidden">
        <header className="flex h-12 shrink-0 items-center justify-between border-b border-zinc-800 bg-zinc-900 px-4">
          <Link href="/" className="flex items-center gap-2">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-emerald-500 font-mono text-sm font-bold text-zinc-950">
              P
            </span>
            <span className="text-sm font-semibold tracking-tight text-zinc-100">
              PrepDeck
            </span>
            <span className="ml-1 hidden text-xs text-zinc-500 sm:inline">
              take-home interview replicator
            </span>
          </Link>
          <SettingsButton />
        </header>
        <main className="min-h-0 flex-1 overflow-auto">{children}</main>
      </body>
    </html>
  );
}
