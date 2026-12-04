"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const linkClass = "inline-flex min-h-11 shrink-0 items-center text-muted-foreground hover:text-foreground aria-[current=page]:text-foreground aria-[current=page]:font-medium bunt:aria-[current=page]:text-primary bunt:aria-[current=page]:underline bunt:aria-[current=page]:decoration-2 bunt:aria-[current=page]:underline-offset-8";

/**
 * Hauptnavigation; auf schmalen Bildschirmen mit kurzen Labels, damit sie nicht umbricht. Verwalten und Texte (ALE-105)
 * nur mit `canManage`; dann fällt auf schmalen Bildschirmen der Name weg (Lernen führt ebenfalls zur Startseite).
 */
export function NavLinks({ canManage = false }: { canManage?: boolean }) {
  const pathname = usePathname() ?? "";
  const current = (active: boolean) => (active ? ("page" as const) : undefined);
  const learning = pathname === "/" || pathname.startsWith("/lernen") || pathname.startsWith("/einpraegen") || pathname.startsWith("/grammatik");

  return (
    <nav className="mx-auto flex max-w-3xl items-center gap-3 overflow-x-auto whitespace-nowrap pr-[max(1rem,env(safe-area-inset-right))] pl-[max(1rem,env(safe-area-inset-left))] text-sm sm:gap-4">
      <Link href="/" className={`${canManage ? "hidden sm:inline-flex" : "inline-flex"} min-h-11 shrink-0 items-center font-semibold`}>
        Vokabeltrainer
      </Link>
      <Link href="/" className={linkClass} aria-current={current(learning)}>
        Lernen
      </Link>
      <Link href="/statistik" className={linkClass} aria-current={current(pathname.startsWith("/statistik"))}>
        Statistik
      </Link>
      {canManage && (
        <Link href="/admin" className={linkClass} aria-label="Vokabeln verwalten" aria-current={current(pathname.startsWith("/admin"))}>
          <span className="hidden sm:inline">Vokabeln verwalten</span>
          <span className="sm:hidden">Verwalten</span>
        </Link>
      )}
      {canManage && (
        <Link href="/texte" className={linkClass} aria-current={current(pathname.startsWith("/texte"))}>
          Texte
        </Link>
      )}
    </nav>
  );
}
