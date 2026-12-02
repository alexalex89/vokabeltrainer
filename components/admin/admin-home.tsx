"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { api, jsonInit } from "@/lib/client";
import { LANGUAGES, LANGUAGE_LABELS, MAX_BULK_LESSONS, type Language } from "@/lib/types";

interface Lesson {
  id: string;
  name: string;
  /** Für alle freigeschaltet (ALE-91); sonst nur für Klassen (ALE-97) bzw. Benutzer mit Einzelfreigabe. */
  releasedToAll: boolean;
  /** releases: nur Einzelfreigaben, die freischalten (ALE-97); classReleases: Klassen, für die die Lektion frei ist. */
  _count: { vocabs: number; releases: number; classReleases?: number };
}
interface Textbook {
  id: string;
  name: string;
  language: Language;
  layoutHint: string;
  lessons: Lesson[];
}

function count(n: number, one: string, many: string) {
  return `${n} ${n === 1 ? one : many}`;
}

/** Freigabestand einer Lektion; Klassen- und Einzelfreigaben setzt man in der Klassen- bzw. Benutzerverwaltung. */
function releaseLabel(l: Lesson): string {
  if (l.releasedToAll) return "für alle frei";
  const parts = [];
  const classes = l._count.classReleases ?? 0;
  if (classes > 0) parts.push(`für ${count(classes, "Klasse", "Klassen")}`);
  if (l._count.releases > 0) parts.push(`für ${l._count.releases} einzeln`);
  return parts.length > 0 ? `gesperrt, ${parts.join(" und ")} frei` : "gesperrt";
}

const LAYOUT_PLACEHOLDER = "z. B. Spalte 1: Vokabel mit Formen, Spalte 2: deutsche Bedeutungen, Spalte 3: Beispiele/Wendungen";

export function AdminHome() {
  const [textbooks, setTextbooks] = useState<Textbook[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [language, setLanguage] = useState<Language>("latein");
  const [layoutHint, setLayoutHint] = useState("");

  const [selected, setSelected] = useState<string[]>([]);

  const load = useCallback(() => {
    api<Textbook[]>("/api/textbooks")
      .then((tbs) => {
        setTextbooks(tbs);
        // Markierungen gelöschter Lektionen verwerfen
        const existing = new Set(tbs.flatMap((tb) => tb.lessons.map((l) => l.id)));
        setSelected((sel) => sel.filter((id) => existing.has(id)));
      })
      .catch((e: Error) => setError(e.message));
  }, []);

  useEffect(load, [load]);

  const select = (ids: string[], on: boolean) =>
    setSelected((sel) => (on ? [...sel, ...ids.filter((id) => !sel.includes(id))] : sel.filter((id) => !ids.includes(id))));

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
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">Vokabeln verwalten</h1>
        <div className="flex flex-wrap gap-2">
          <Button asChild variant="outline" className="h-11 md:h-9">
            <Link href="/admin/klassen">Klassen verwalten</Link>
          </Button>
          <Button asChild variant="outline" className="h-11 md:h-9">
            <Link href="/admin/benutzer">Benutzer verwalten</Link>
          </Button>
        </div>
      </div>
      {error && <p className="text-destructive">{error}</p>}

      {textbooks && textbooks.some((tb) => tb.lessons.length > 0) && <BulkExportBar selected={selected} />}

      {textbooks?.map((tb) => (
        <TextbookCard key={tb.id} textbook={tb} run={run} selected={selected} select={select} />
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

/** Sammel-Export (ALE-88): markierte Lektionen aller Bücher als eine CSV. */
function BulkExportBar({ selected }: { selected: string[] }) {
  const tooMany = selected.length > MAX_BULK_LESSONS;
  const href = `/api/export/csv?${selected.map((id) => `lesson=${encodeURIComponent(id)}`).join("&")}`;
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <span className="text-sm text-muted-foreground">{selected.length} markiert</span>
      {selected.length > 0 && !tooMany ? (
        <Button asChild variant="secondary">
          <a href={href}>CSV exportieren</a>
        </Button>
      ) : (
        <Button variant="secondary" disabled>
          CSV exportieren
        </Button>
      )}
      {tooMany && <span className="text-sm text-destructive">Bitte höchstens {MAX_BULK_LESSONS} Lektionen markieren.</span>}
    </div>
  );
}

function TextbookCard({
  textbook,
  run,
  selected,
  select,
}: {
  textbook: Textbook;
  run: (a: () => Promise<unknown>) => Promise<void>;
  selected: string[];
  select: (ids: string[], on: boolean) => void;
}) {
  const lessonIds = textbook.lessons.map((l) => l.id);
  const allSelected = lessonIds.length > 0 && lessonIds.every((id) => selected.includes(id));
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

        {lessonIds.length > 0 && (
          <Button variant="ghost" size="sm" onClick={() => select(lessonIds, !allSelected)}>
            {allSelected ? "Keine markieren" : "Alle markieren"}
          </Button>
        )}

        <ul className="divide-y">
          {textbook.lessons.map((l) => (
            <li key={l.id} className="flex flex-wrap items-center justify-between gap-x-2 py-1">
              {/* Basis 12rem: auf schmalen Bildschirmen rutschen Anzahl und Knöpfe in die nächste Zeile, der Name bleibt lesbar */}
              <label className="flex min-h-11 min-w-0 grow basis-48 items-center gap-3">
                <input
                  type="checkbox"
                  className="size-5 shrink-0 accent-primary"
                  aria-label={`${l.name} markieren`}
                  checked={selected.includes(l.id)}
                  onChange={(e) => select([l.id], e.target.checked)}
                />
                <Link href={`/admin/lektion/${l.id}`} className="min-w-0 break-words underline-offset-2 hover:underline">
                  {l.name}
                </Link>
              </label>
              <span className="flex flex-wrap items-center gap-1 text-sm text-muted-foreground">
                {l._count.vocabs} Vokabeln
                <span data-testid={`release-${l.id}`} className={l.releasedToAll ? undefined : "font-medium text-foreground"}>
                  · {releaseLabel(l)}
                </span>
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() =>
                    // Sperren blendet die Lektion bei allen ohne Klassen- oder Einzelfreigabe sofort aus; der Lernstand bleibt
                    (l.releasedToAll
                      ? confirm(`Lektion „${l.name}“ für alle sperren? Wer keine Klassen- oder Einzelfreigabe hat, sieht sie nicht mehr. Der Lernstand bleibt erhalten.`)
                      : true) &&
                    run(() => api(`/api/lessons/${l.id}`, jsonInit("PUT", { releasedToAll: !l.releasedToAll })))
                  }
                >
                  {l.releasedToAll ? "Sperren" : "Für alle freigeben"}
                </Button>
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
