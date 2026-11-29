"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { VocabFields, toEditable, toPayload, type EditableVocab } from "@/components/admin/vocab-fields";
import type { Language, VocabDraft } from "@/lib/types";

/**
 * Prüfansicht: Entwürfe aus Foto- oder CSV-Import korrigieren, bevor sie gespeichert werden.
 * Gespeichert wird erst mit „Speichern“ – vorher landet nichts in der Datenbank.
 */
export function ReviewTable({
  language,
  drafts,
  notes = [],
  onSave,
  onCancel,
}: {
  language: Language;
  drafts: VocabDraft[];
  notes?: string[];
  onSave: (items: ReturnType<typeof toPayload>[]) => Promise<void>;
  onCancel: () => void;
}) {
  const [rows, setRows] = useState<(EditableVocab & { key: number })[]>(() => drafts.map((d, i) => ({ ...toEditable(d), key: i })));
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    setSaving(true);
    setError(null);
    try {
      await onSave(rows.map(toPayload));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle>Prüfen und korrigieren ({rows.length})</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {notes.length > 0 && (
          <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground" aria-label="Hinweise">
            {notes.map((n, i) => (
              <li key={i}>{n}</li>
            ))}
          </ul>
        )}
        {rows.map((row, i) => (
          <div key={row.key} className="space-y-2 rounded-md border p-3" data-testid="review-row">
            <VocabFields
              idPrefix={`review-${row.key}`}
              value={row}
              language={language}
              onChange={(v) => setRows((rs) => rs.map((r, j) => (j === i ? { ...v, key: r.key } : r)))}
            />
            <Button type="button" variant="ghost" size="sm" onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}>
              Entfernen
            </Button>
          </div>
        ))}
        {error && <p className="text-sm text-destructive">{error}</p>}
        <div className="flex gap-2">
          <Button onClick={save} disabled={saving || rows.length === 0}>
            {rows.length} Vokabeln speichern
          </Button>
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            Verwerfen
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
