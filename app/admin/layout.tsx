import Link from "next/link";
import { canManageRequest } from "@/lib/auth";

/** Die Verwaltung nur für die Rolle "Admin"; alle anderen bekommen einen Hinweis statt eines Fehlers. */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  if (await canManageRequest()) return children;
  return (
    <div className="space-y-3">
      <h1 className="text-xl font-semibold">Keine Berechtigung</h1>
      <p className="text-muted-foreground">Die Verwaltung ist nur für Admins. Lernen und die Statistik kannst du wie gewohnt nutzen.</p>
      <Link href="/" className="inline-flex min-h-11 items-center underline">
        Zum Lernen
      </Link>
    </div>
  );
}
