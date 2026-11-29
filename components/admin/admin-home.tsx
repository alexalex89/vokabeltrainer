"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, jsonInit } from "@/lib/client";
import { LANGUAGES, LANGUAGE_LABELS, type Language } from "@/lib/types";

interface Lesson {
  id: string;
  name: string;
  _count: { vocabs: number };
}
interface Textbook {
  id: string;
  name: string;
  language: Language;
  layoutHint: string;
  lessons: Lesson[];
}

const LAYOUT_PLACEHOLDER = "z. B. Spalte 1: Vokabel mit Formen, Spalte 2: deutsche Bedeutungen, Spalte 3: Beispiele/Wendungen";

export function AdminHome() {
  const [textbooks, setTextbooks] = useState<Textbook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<Language>("latein");
  const [layoutHint, setLayoutHint] = useState("");

  const load = useCallback(() => {
    api<Textbook[]>("/api/textbooks")
      .then(setTextbooks)
      .catch((e: Error) => setError(e.message));
  }, []);
  useEffect(load, [load]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    try {
      await action();
      load();
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function createTextbook(e: React.FormEvent) {
    e.preventDefault();
    await run(async () => {
      await api("/api/textbooks", jsonInit("POST", { name, language, layoutHint }));
      setName("");
      setLayoutHint("");
    });
  }

  return (
    <div className="space-y-6">
      <h1 className="text-xl font-semibold">Vokabeln verwalten</h1>
      {error && <p className="text-destructive">{error}</p>}

      {textbooks?.map((tb) => (
        <TextbookCard key={tb.id} textbook={tb} run={run} />
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Neues Schulbuch</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={createTextbook} className="space-y-3">
            <div className="flex gap-2">
              <Input aria-label="Name des Schulbuchs" placeholder="Name des Schulbuchs" value={name} onChange={(e) => setName(e.target.value)} required />
              <select aria-label="Sprache" className="h-9 rounded-md border bg-transparent px-2 text-sm" value={language} onChange={(e) => setLanguage(e.target.value as Language)}>
                {LANGUAGES.map((l) => (
                  <option key={l} value={l}>
                    {LANGUAGE_LABELS[l]}
                  </option>
                ))}
              </select>
            </div>
            <Textarea aria-label="Seitenlayout" placeholder={`Seitenlayout für den Foto-Import – ${LAYOUT_PLACEHOLDER}`} value={layoutHint} onChange={(e) => setLayoutHint(e.target.value)} />
            <Button type="submit">Anlegen</Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function TextbookCard({ textbook, run }: { textbook: Textbook; run: (a: () => Promise<unknown>) => Promise<void> }) {
  const [lessonName, setLessonName] = useState("");
  const [editing, setEditing] = useState(false);
  const [name, setName] = useState(textbook.name);
  const [layoutHint, setLayoutHint] = useState(textbook.layoutHint);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <span>
            {textbook.name} <span className="text-sm font-normal text-muted-foreground">· {LANGUAGE_LABELS[textbook.language]}</span>
          </span>
          <span className="flex gap-1">
            <Button variant="ghost" size="sm" onClick={() => setEditing((e) => !e)}>
              {editing ? "Schließen" : "Bearbeiten"}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={() =>
                confirm(`„${textbook.name}“ mit allen Lektionen und Vokabeln löschen?`) &&
                run(() => api(`/api/textbooks/${textbook.id}`, { method: "DELETE" }))
              }
            >
              Löschen
            </Button>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {editing && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              run(async () => {
                await api(`/api/textbooks/${textbook.id}`, jsonInit("PUT", { name, layoutHint }));
                setEditing(false);
              });
            }}
          >
            <Input aria-label="Name" value={name} onChange={(e) => setName(e.target.value)} required />
            <Textarea aria-label="Seitenlayout" placeholder={LAYOUT_PLACEHOLDER} value={layoutHint} onChange={(e) => setLayoutHint(e.target.value)} />
            <Button type="submit" size="sm">
              Speichern
            </Button>
          </form>
        )}

        <ul className="divide-y">
          {textbook.lessons.map((l) => (
            <li key={l.id} className="flex items-center justify-between gap-2 py-2">
              <Link href={`/admin/lektion/${l.id}`} className="underline-offset-2 hover:underline">
                {l.name}
              </Link>
              <span className="flex items-center gap-1 text-sm text-muted-foreground">
                {l._count.vocabs} Vokabeln
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    const n = prompt("Neuer Name der Lektion", l.name);
                    if (n?.trim()) run(() => api(`/api/lessons/${l.id}`, jsonInit("PUT", { name: n })));
                  }}
                >
                  Umbenennen
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => confirm(`Lektion „${l.name}“ mit allen Vokabeln löschen?`) && run(() => api(`/api/lessons/${l.id}`, { method: "DELETE" }))}
                >
                  Löschen
                </Button>
              </span>
            </li>
          ))}
        </ul>

        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            run(async () => {
              await api(`/api/textbooks/${textbook.id}/lessons`, jsonInit("POST", { name: lessonName }));
              setLessonName("");
            });
          }}
        >
          <Input aria-label="Neue Lektion" placeholder="Neue Lektion, z. B. Lektion 5" value={lessonName} onChange={(e) => setLessonName(e.target.value)} required />
          <Button type="submit" variant="secondary">
            Hinzufügen
          </Button>
        </form>
      </CardContent>
    </Card>
  );
}
