"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/client";
import type { SkippedWord } from "@/lib/latin/grammar-api";

interface Report {
  applicable: boolean;
  usable?: number;
  other?: number;
  skipped?: SkippedWord[];
}

/**
 * Formentrainer (ALE-99): welche Wörter der Lektion nicht in Grammatik-Übungen kommen und warum. Nur lesen; das
 * Bestätigen unsicherer Wörter kommt später. `version` lädt neu, wenn sich die Vokabeln geändert haben.
 */
export function GrammarSkipList({ lessonId, version }: { lessonId: string; version: unknown }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Report>(`/api/lessons/${lessonId}/grammar`)
      .then((r) => !cancelled && (setReport(r), setError(null)))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [lessonId, version]);

  if (error) return <p className="text-sm text-destructive">{error}</p>;
  if (!report?.applicable) return null;
  const skipped = report.skipped ?? [];

  return (
    <Card data-testid="grammar-skip-list">
      <CardHeader>
        <CardTitle>Grammatik: übersprungene Wörter ({skipped.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2 text-sm">
        <p className="text-muted-foreground">
          {report.usable} Wörter kommen in den Formentrainer
          {report.other ? `, ${report.other} sonstige Wörter (keine Formen) werden nicht geübt` : ""}. Unsichere Wörter lassen sich oft durch einen ausgeschriebenen Genitiv bzw. die 1. P. Sg. beheben.
        </p>
        {skipped.length > 0 && (
          <ul className="divide-y">
            {skipped.map((w) => (
              <li key={w.id} className="flex flex-wrap items-baseline justify-between gap-x-3 py-1.5">
                <span className="font-medium break-words">{w.term}</span>
                <span className="text-muted-foreground">
                  {w.status === "unsure" ? "unsicher: " : "ausgeschlossen: "}
                  {w.reason}
                </span>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
