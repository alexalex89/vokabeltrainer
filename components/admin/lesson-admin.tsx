"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ReviewTable } from "@/components/admin/review-table";
import { VocabFields, emptyEditable, toEditable, toPayload, type EditableVocab } from "@/components/admin/vocab-fields";
import { api, jsonInit } from "@/lib/client";
import { downscaleImage } from "@/lib/image-resize";
import { toDraft } from "@/lib/vocab-input";
import { LANGUAGE_LABELS, type Language, type VocabDraft } from "@/lib/types";

interface Lesson {
  id: string;
  name: string;
  textbook: { id: string; name: string; language: Language };
}
type Vocab = Parameters<typeof toDraft>[0] & { id: string; box: number; wrongCount: number };

interface Review {
  drafts: VocabDraft[];
  notes: string[];
}

export function LessonAdmin({ lessonId }: { lessonId: string }) {
  const [lesson, setLesson] = useState<Lesson | null>(null);
  const [vocabs, setVocabs] = useState<Vocab[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [review, setReview] = useState<Review | null>(null);
  const [editing, setEditing] = useState<{ id: string | null; value: EditableVocab } | null>(null);
  const photoInput = useRef<HTMLInputElement>(null);
  const csvInput = useRef<HTMLInputElement>(null);

  const load = useCallback(() => {
    Promise.all([api<Lesson>(`/api/lessons/${lessonId}`), api<Vocab[]>(`/api/lessons/${lessonId}/vocabs`)])
      .then(([l, v]) => {
        setLesson(l);
        setVocabs(v);
      })
      .catch((e: Error) => setError(e.message));
  }, [lessonId]);
  useEffect(load, [load]);

  if (!lesson) return error ? <p className="text-destructive">{error}</p> : <p className="text-muted-foreground">Lade …</p>;
  const language = lesson.textbook.language;

  async function withBusy(label: string, action: () => Promise<void>) {
    setBusy(label);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function importPhoto(file: File) {
    await withBusy("Foto wird gelesen … (kann bis zu einer Minute dauern)", async () => {
      const form = new FormData();
      form.append("lessonId", lessonId);
      form.append("image", await downscaleImage(file), "seite.jpg");
      const r = await api<{ drafts: VocabDraft[]; skipped: string[] }>("/api/import/photo", { method: "POST", body: form });
      setReview({ drafts: r.drafts, notes: r.skipped.map((s) => `Übersprungen: ${s}`) });
    });
  }

  async function importCsv(file: File) {
    await withBusy("CSV wird gelesen …", async () => {
      const r = await api<{ drafts: VocabDraft[]; errors: { line: number; message: string }[] }>(`/api/lessons/${lessonId}/csv`, {
        method: "POST",
        headers: { "Content-Type": "text/csv" },
        body: await file.text(),
      });
      setReview({ drafts: r.drafts, notes: r.errors.map((e) => `Zeile ${e.line}: ${e.message}`) });
    });
  }

  async function saveEdit() {
    if (!editing) return;
    await withBusy("Speichern …", async () => {
      const payload = toPayload(editing.value);
      if (editing.id) await api(`/api/vocabs/${editing.id}`, jsonInit("PUT", payload));
      else await api(`/api/lessons/${lessonId}/vocabs`, jsonInit("POST", payload));
      setEditing(null);
      load();
    });
  }

  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin" className="text-sm text-muted-foreground hover:underline">
          ← {lesson.textbook.name}
        </Link>
        <h1 className="text-xl font-semibold">
          {lesson.name} <span className="text-sm font-normal text-muted-foreground">· {LANGUAGE_LABELS[language]}</span>
        </h1>
      </div>

      {error && <p className="text-destructive">{error}</p>}
      {busy && <p className="text-muted-foreground">{busy}</p>}

      {review ? (
        <ReviewTable
          language={language}
          drafts={review.drafts}
          notes={review.notes}
          onCancel={() => setReview(null)}
          onSave={async (items) => {
            await api(`/api/lessons/${lessonId}/vocabs`, jsonInit("POST", { items }));
            setReview(null);
            load();
          }}
        />
      ) : (
        <div className="flex flex-wrap gap-2">
          <Button onClick={() => photoInput.current?.click()} disabled={!!busy}>
            Foto importieren
          </Button>
          <Button variant="secondary" onClick={() => csvInput.current?.click()} disabled={!!busy}>
            CSV importieren
          </Button>
          <Button variant="secondary" asChild>
            <a href={`/api/lessons/${lessonId}/csv`}>CSV exportieren</a>
          </Button>
          <Button variant="outline" onClick={() => setEditing({ id: null, value: emptyEditable() })} disabled={!!busy}>
            Vokabel hinzufügen
          </Button>
          <input
            ref={photoInput}
            type="file"
            accept="image/*"
            capture="environment"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importPhoto(f);
            }}
          />
          <input
            ref={csvInput}
            type="file"
            accept=".csv,text/csv"
            hidden
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = "";
              if (f) importCsv(f);
            }}
          />
        </div>
      )}

      {editing && (
        <Card>
          <CardHeader>
            <CardTitle>{editing.id ? "Vokabel bearbeiten" : "Neue Vokabel"}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            <VocabFields idPrefix="edit" value={editing.value} language={language} onChange={(value) => setEditing({ ...editing, value })} />
            <div className="flex gap-2">
              <Button onClick={saveEdit} disabled={!!busy}>
                Speichern
              </Button>
              <Button variant="outline" onClick={() => setEditing(null)}>
                Abbrechen
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardHeader>
          <CardTitle>Vokabeln ({vocabs.length})</CardTitle>
        </CardHeader>
        <CardContent>
          {vocabs.length === 0 && <p className="text-sm text-muted-foreground">Noch keine Vokabeln – am schnellsten per Foto-Import.</p>}
          <ul className="divide-y">
            {vocabs.map((v) => {
              const d = toDraft(v);
              return (
                <li key={v.id} className="flex items-start justify-between gap-2 py-2">
                  <div className="min-w-0">
                    <div className="font-medium break-words">
                      {d.term}
                      {d.stemForms && <span className="font-normal text-muted-foreground">, {d.stemForms}</span>}
                      {d.genitive && <span className="font-normal text-muted-foreground">, {d.genitive}</span>}
                      {d.genus && <span className="font-normal text-muted-foreground"> {d.genus}.</span>}
                      {d.irregular && <span className="font-normal text-muted-foreground"> – {d.simplePast} – {d.pastParticiple}</span>}
                    </div>
                    <div className="text-sm text-muted-foreground break-words">{d.meanings.join(", ")}</div>
                    {d.example && <div className="text-xs italic text-muted-foreground break-words">{d.example}</div>}
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    <span className="text-xs text-muted-foreground">Fach {v.box}</span>
                    <Button variant="ghost" size="sm" onClick={() => setEditing({ id: v.id, value: toEditable(d) })}>
                      Bearbeiten
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() =>
                        confirm(`„${d.term}“ löschen?`) &&
                        withBusy("Löschen …", async () => {
                          await api(`/api/vocabs/${v.id}`, { method: "DELETE" });
                          load();
                        })
                      }
                    >
                      Löschen
                    </Button>
                  </div>
                </li>
              );
            })}
          </ul>
        </CardContent>
      </Card>
    </div>
  );
}
