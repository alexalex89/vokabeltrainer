"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorMessage } from "@/components/error-message";
import { api, jsonInit } from "@/lib/client";
import { LANGUAGES, LANGUAGE_LABELS, type Language } from "@/lib/types";

export interface SchoolClassSummary {
  id: string;
  name: string;
  languages: Language[];
  userCount: number;
  lessonIds: string[];
}

interface Textbook {
  id: string;
  name: string;
  language: Language;
  lessons: { id: string; name: string; releasedToAll: boolean }[];
}

/**
 * Klassen (ALE-97): Name, Fächer und Lektionsfreigaben. Benutzer einer Klasse sehen die für ihre Klasse oder für alle
 * freien Lektionen ihrer Fächer. Die Zuordnung der Benutzer erfolgt in „Benutzer verwalten“.
 */
export function ClassAdmin() {
  const [classes, setClasses] = useState<SchoolClassSummary[] | null>(null);
  const [textbooks, setTextbooks] = useState<Textbook[]>([]);
  const [error, setError] = useState<Error | null>(null);
  const [name, setName] = useState("");
  // Während einer Änderung sind die Klassenkarten gesperrt: Jede Änderung rechnet mit dem zuletzt geladenen Stand
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    () =>
      Promise.all([api<SchoolClassSummary[]>("/api/classes"), api<Textbook[]>("/api/textbooks")])
        .then(([c, t]) => {
          setClasses(c);
          setTextbooks(t);
        })
        .catch((e: Error) => setError(e)),
    [],
  );
  useEffect(() => {
    load();
  }, [load]);

  async function run(action: () => Promise<unknown>) {
    setError(null);
    setBusy(true);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    }
    await load();
    setBusy(false);
  }

  const create = (e: React.FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    // Name nur bei Erfolg leeren, damit er nach einem Fehler (z. B. doppelt) korrigiert werden kann
    setError(null);
    api("/api/classes", jsonInit("POST", { name }))
      .then(() => {
        setName("");
        load();
      })
      .catch((e: Error) => setError(e));
  };

  return (
    <div className="space-y-6">
      <div className="space-y-1">
        <div className="flex flex-wrap gap-x-4">
          <Link href="/admin" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline">
            ← Vokabeln verwalten
          </Link>
          <Link href="/admin/benutzer" className="inline-flex min-h-11 items-center text-sm text-muted-foreground underline-offset-2 hover:underline">
            Benutzer verwalten
          </Link>
        </div>
        <h1 className="text-xl font-semibold">Klassen verwalten</h1>
        <p className="text-sm text-muted-foreground">
          Eine Klasse legt fest, welche Fächer und Lektionen ihre Benutzer sehen. Benutzer ordnest du in „Benutzer verwalten“ zu.
        </p>
      </div>
      {error && <ErrorMessage error={error} />}

      {classes && classes.length === 0 && <p className="text-muted-foreground">Noch keine Klassen angelegt.</p>}

      {classes?.map((c) => (
        <ClassCard key={c.id} schoolClass={c} textbooks={textbooks} run={run} busy={busy} />
      ))}

      <Card>
        <CardHeader>
          <CardTitle>Neue Klasse</CardTitle>
        </CardHeader>
        <CardContent>
          <form onSubmit={create} className="flex flex-wrap gap-2">
            <Input aria-label="Name der Klasse" placeholder="z. B. 6b" className="h-11 min-w-0 flex-1 md:h-9" value={name} onChange={(e) => setName(e.target.value)} />
            <Button type="submit" className="h-11 md:h-9" disabled={!name.trim()}>
              Klasse anlegen
            </Button>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function ClassCard({
  schoolClass: c,
  textbooks,
  run,
  busy,
}: {
  schoolClass: SchoolClassSummary;
  textbooks: Textbook[];
  run: (a: () => Promise<unknown>) => void;
  busy: boolean;
}) {
  const released = new Set(c.lessonIds);
  const books = textbooks.filter((t) => c.languages.includes(t.language) && t.lessons.length > 0);

  const setLanguage = (language: Language, on: boolean) => {
    const languages = on ? [...c.languages, language] : c.languages.filter((l) => l !== language);
    run(() => api(`/api/classes/${c.id}`, jsonInit("PUT", { languages })));
  };
  const rename = () => {
    const n = prompt("Neuer Name der Klasse", c.name);
    if (n?.trim()) run(() => api(`/api/classes/${c.id}`, jsonInit("PUT", { name: n })));
  };
  const remove = () => {
    const who =
      c.userCount === 0
        ? "Ihr ist kein Benutzer zugeordnet."
        : `${c.userCount === 1 ? "1 Benutzer ist" : `${c.userCount} Benutzer sind`} danach ohne Klasse und sehen dann nur die für alle freien Lektionen aller Fächer.`;
    if (confirm(`Klasse „${c.name}“ löschen? ${who} Der Lernstand bleibt erhalten.`)) run(() => api(`/api/classes/${c.id}`, { method: "DELETE" }));
  };
  const toggle = (lessonId: string, on: boolean) => run(() => api(`/api/lessons/${lessonId}/class-releases/${c.id}`, { method: on ? "PUT" : "DELETE" }));

  return (
    <Card data-testid={`class-${c.id}`}>
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <span className="break-all">
            {c.name} <span className="text-sm font-normal text-muted-foreground">· {c.userCount === 1 ? "1 Benutzer" : `${c.userCount} Benutzer`}</span>
          </span>
          <span className="flex gap-1">
            <Button variant="ghost" size="sm" disabled={busy} onClick={rename}>
              Umbenennen
            </Button>
            <Button variant="ghost" size="sm" disabled={busy} onClick={remove}>
              Löschen
            </Button>
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <fieldset className="space-y-1">
          <legend className="text-sm font-medium">Fächer</legend>
          <div className="flex flex-wrap gap-x-4">
            {LANGUAGES.map((l) => (
              <label key={l} className="flex min-h-11 items-center gap-2">
                <input
                  type="checkbox"
                  className="size-5 accent-primary"
                  checked={c.languages.includes(l)}
                  disabled={busy}
                  onChange={(e) => setLanguage(l, e.target.checked)}
                />
                {LANGUAGE_LABELS[l]}
              </label>
            ))}
          </div>
        </fieldset>

        <div className="space-y-3">
          <h3 className="text-sm font-medium">Freigegebene Lektionen</h3>
          {c.languages.length === 0 && <p className="text-sm text-muted-foreground">Wähle zuerst die Fächer der Klasse.</p>}
          {c.languages.length > 0 && books.length === 0 && <p className="text-sm text-muted-foreground">Für diese Fächer gibt es noch keine Lektionen.</p>}
          {books.map((tb) => (
            <div key={tb.id}>
              <h4 className="text-sm">
                {tb.name} <span className="text-muted-foreground">({LANGUAGE_LABELS[tb.language] ?? tb.language})</span>
              </h4>
              <ul className="divide-y">
                {tb.lessons.map((l) => (
                  <li key={l.id}>
                    <label className="flex min-h-11 items-center gap-3">
                      <input
                        type="checkbox"
                        className="size-5 shrink-0 accent-primary"
                        checked={l.releasedToAll || released.has(l.id)}
                        disabled={l.releasedToAll || busy}
                        onChange={(e) => toggle(l.id, e.target.checked)}
                      />
                      <span className="min-w-0 break-words">{l.name}</span>
                      {l.releasedToAll && <span className="text-xs text-muted-foreground">für alle frei</span>}
                    </label>
                  </li>
                ))}
              </ul>
            </div>
          ))}
          <p className="text-xs text-muted-foreground">Eine entzogene Freigabe blendet die Lektion aus. Der Lernstand darin bleibt erhalten.</p>
        </div>
      </CardContent>
    </Card>
  );
}
