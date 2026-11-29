import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Vokabeltrainer", template: "%s – Vokabeltrainer" },
  description: "Vokabeltrainer für Latein und Englisch",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="de">
      <body className="min-h-dvh antialiased">
        <header className="border-b">
          <nav className="mx-auto flex max-w-3xl items-center gap-4 px-4 py-3 text-sm">
            <Link href="/" className="font-semibold">
              Vokabeltrainer
            </Link>
            <Link href="/" className="text-muted-foreground hover:text-foreground">
              Lernen
            </Link>
            <Link href="/statistik" className="text-muted-foreground hover:text-foreground">
              Statistik
            </Link>
            <Link href="/admin" className="text-muted-foreground hover:text-foreground">
              Vokabeln verwalten
            </Link>
          </nav>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-6">{children}</main>
      </body>
    </html>
  );
}
