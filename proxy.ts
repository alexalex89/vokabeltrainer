import { NextResponse, type NextRequest } from "next/server";
import { canManage } from "@/lib/auth";

/**
 * Pfade, die Lernen (inkl. eigene Fächer `/api/me`, ALE-97), Einprägen (ALE-96, Grammatik einer Lektion ALE-102), Statistik und das Übersetzen freigegebener Texte (ALE-105, nur GET; Erzeugen und Freigeben unter /api/texts/manage bleiben Verwaltung) brauchen, plus Health-Check und Design-Wahl (ALE-89, gibt keine Rechte). Alles andere unter /api ist Verwaltung
 * und nur mit der Rolle "Admin" erlaubt (deny-by-default: neue Routen sind automatisch geschützt).
 * Mutationen außerhalb von /api (z. B. Server Actions) erfasst dieser Proxy nicht, siehe lib/auth.ts.
 */
export const LEARNING_API_PATHS: readonly string[] = ["/api/design", "/api/grammar/answer", "/api/grammar/due", "/api/grammar/lemma/answer", "/api/grammar/lesson", "/api/grammar/lookup", "/api/grammar/sentences", "/api/grammar/sentences/answer", "/api/grammar/sort/answer", "/api/grammar/tasks", "/api/grammar/topics", "/api/health", "/api/me", "/api/overview", "/api/practice", "/api/practice/answer", "/api/stats", "/api/study", "/api/texts"];

export function proxy(req: NextRequest) {
  if (LEARNING_API_PATHS.includes(req.nextUrl.pathname) || canManage(req.headers)) return NextResponse.next();
  // Eigener Fehlercode, damit lib/client.ts das nicht mit einer abgelaufenen Anmeldung am Proxy verwechselt
  return NextResponse.json(
    { error: "Forbidden", details: "Dafür fehlen dir die Rechte. Die Verwaltung ist nur für Admins." },
    { status: 403 },
  );
}

export const config = { matcher: "/api/:path*" };
