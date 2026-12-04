import type { Metadata } from "next";
import { TextAdmin } from "@/components/texts/admin/text-admin";
import { TextTranslate } from "@/components/texts/translate/text-translate";
import { canManageRequest } from "@/lib/auth";

export const metadata: Metadata = { title: "Texte" };

/**
 * Lateintexte übersetzen (ALE-105). Über den direkten Pfad für alle erreichbar; im Menü steht die Seite nur für Admins,
 * und nur Admins sehen den Bereich zum Erzeugen und Freigeben (dessen API ist admin-only, siehe proxy.ts).
 */
export default async function TextePage() {
  const isAdmin = await canManageRequest();
  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-semibold">Texte übersetzen</h1>
        <p className="text-sm text-muted-foreground">Übersetze den Text, decke dann den Vorschlag auf und bewerte dich selbst.</p>
      </div>
      <TextTranslate />
      {isAdmin && <TextAdmin />}
    </div>
  );
}
