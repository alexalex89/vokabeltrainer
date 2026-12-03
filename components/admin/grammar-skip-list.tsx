"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { FormTable } from "@/components/grammar/grammar-trainer";
import { api, jsonInit } from "@/lib/client";
import { NOUN_PARADIGMS, PARADIGM_LABELS, VERB_PARADIGMS, formTable, plain, type Flag, type Paradigm } from "@/lib/latin/forms";
import { parseHeadword, suggestStem } from "@/lib/latin/stems";
import type { SkippedWord } from "@/lib/latin/grammar-api";

interface Report {
  applicable: boolean;
  usable?: number;
  other?: number;
  skipped?: SkippedWord[];
}

const selectClass = "h-11 rounded-md border bg-transparent px-2 text-base md:h-9 md:text-sm";

/**
 * Formentrainer (ALE-99): welche Wörter der Lektion nicht in Grammatik-Übungen kommen und warum. Unsichere Wörter
 * bestätigt der Admin mit Paradigma und Stamm (ALE-101). `version` lädt neu, wenn sich die Vokabeln geändert haben.
 */
export function GrammarSkipList({ lessonId, version }: { lessonId: string; version: unknown }) {
  const [report, setReport] = useState<Report | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reload, setReload] = useState(0);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Report>(`/api/lessons/${lessonId}/grammar`)
      .then((r) => !cancelled && (setReport(r), setError(null)))
      .catch((e: Error) => !cancelled && setError(e.message));
    return () => {
      cancelled = true;
    };
  }, [lessonId, version, reload]);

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
          {report.other ? `, ${report.other} sonstige Wörter (keine Formen) werden nicht geübt` : ""}. Unsichere Wörter lassen sich oft durch einen ausgeschriebenen Genitiv bzw. die 1. P. Sg. beheben – oder du bestätigst sie hier.
        </p>
        {skipped.length > 0 && (
          <ul className="divide-y">
            {skipped.map((w) => (
              <li key={w.id} className="space-y-2 py-1.5">
                <div className="flex flex-wrap items-center justify-between gap-x-3">
                  <span className="font-medium break-words">{w.term}</span>
                  <span className="flex items-center gap-2 text-muted-foreground">
                    {w.status === "unsure" ? "unsicher: " : "ausgeschlossen: "}
                    {w.reason}
                    {w.status === "unsure" && open !== w.id && (
                      <Button type="button" variant="outline" className="h-11 md:h-8" onClick={() => setOpen(w.id)}>
                        Bestätigen
                      </Button>
                    )}
                  </span>
                </div>
                {open === w.id && (
                  <ConfirmForm
                    word={w}
                    onCancel={() => setOpen(null)}
                    onStale={() => setReload((r) => r + 1)}
                    onDone={() => {
                      setOpen(null);
                      setReload((r) => r + 1);
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

/** Paradigma (nach Wortart), Stamm (vorbelegt mit dem Vorschlag) und bei Substantiven Neutrum/nur Plural, mit Formen-Vorschau. */
function ConfirmForm({ word, onCancel, onDone, onStale }: { word: SkippedWord; onCancel: () => void; onDone: () => void; onStale: () => void }) {
  const isVerb = word.wordType === "verb";
  const paradigms: readonly Paradigm[] = isVerb ? VERB_PARADIGMS : NOUN_PARADIGMS;
  const [paradigm, setParadigm] = useState<Paradigm | "">("");
  const [neuter, setNeuter] = useState(word.genus?.trim().toLowerCase().startsWith("n") ?? false);
  const [pluralOnly, setPluralOnly] = useState(false);
  /** null = Vorschlag übernehmen, bis der Admin selbst etwas eingibt. */
  const [stemInput, setStemInput] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Die a-Deklination hat keine Neutra: dort wird Neutrum weder angeboten noch gesendet
  const neuterPossible = !isVerb && paradigm !== "decl-a";
  const flags: Flag[] = isVerb ? [] : [...(neuter && neuterPossible ? (["neuter"] as const) : []), ...(pluralOnly ? (["pluralOnly"] as const) : [])];
  const suggestion = paradigm ? suggestStem({ term: word.term, stemForms: word.stemForms, genitive: word.genitive, genus: word.genus, wordType: word.wordType }, paradigm, flags) : null;
  const stem = paradigm === "posse" ? "" : (stemInput ?? suggestion ?? "");
  const needsStem = paradigm !== "esse" && paradigm !== "posse";
  const preview = paradigm && (stem || !needsStem) ? formTable({ vocabId: word.id, paradigm, stem: plain(stem), flags, lemma: plain(parseHeadword(word.term).lemma) }) : [];

  async function save() {
    if (!paradigm) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/vocabs/${word.id}/lexeme`, jsonInit("PUT", { paradigm, stem, flags }));
      onDone();
    } catch (e) {
      setError((e as Error).message);
      // z. B. 409, weil das Wort inzwischen nicht mehr unsicher ist: Liste aktualisieren. Ist es noch unsicher, bleiben
      // Formular und Meldung stehen; sonst verschwindet es aus der Liste.
      onStale();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3 rounded-md border p-3" data-testid="confirm-form">
      <div className="flex flex-wrap items-center gap-2">
        <select aria-label="Paradigma" className={selectClass} value={paradigm} onChange={(e) => {
            setParadigm(e.target.value as Paradigm | "");
            // Neues Paradigma: wieder dessen Vorschlag zeigen
            setStemInput(null);
          }}>
          <option value="">Paradigma wählen …</option>
          {paradigms.map((p) => (
            <option key={p} value={p}>
              {PARADIGM_LABELS[p]}
            </option>
          ))}
        </select>
        {paradigm !== "posse" && (
          <Input
            aria-label="Stamm"
            className="h-11 w-40 text-base md:h-9 md:text-sm"
            placeholder="Stamm"
            value={stem}
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={100}
            onChange={(e) => setStemInput(e.target.value)}
          />
        )}
      </div>
      {!isVerb && (
        <div className="flex flex-wrap gap-4">
          {neuterPossible && (
            <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-8">
              <input type="checkbox" className="size-5" checked={neuter} onChange={(e) => setNeuter(e.target.checked)} />
              Neutrum
            </label>
          )}
          <label className="flex min-h-11 cursor-pointer items-center gap-2 md:min-h-8">
            <input type="checkbox" className="size-5" checked={pluralOnly} onChange={(e) => setPluralOnly(e.target.checked)} />
            nur Plural
          </label>
        </div>
      )}
      {preview.length > 0 && (
        <div>
          <p className="text-muted-foreground">Vorschau der Formen:</p>
          <FormTable rows={preview} />
        </div>
      )}
      {error && <p className="text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button type="button" className="h-11 md:h-9" disabled={!paradigm || (needsStem && !stem) || busy} onClick={() => void save()}>
          Speichern
        </Button>
        <Button type="button" variant="secondary" className="h-11 md:h-9" onClick={onCancel}>
          Abbrechen
        </Button>
      </div>
    </div>
  );
}
