"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorMessage } from "@/components/error-message";
import { FormTable } from "@/components/grammar/grammar-trainer";
import { PatternTables } from "@/components/grammar/pattern-table";
import { api } from "@/lib/client";
import { plain, type TableRow } from "@/lib/latin/forms";
import type { LookupWord } from "@/lib/latin/grammar-api";
import type { PatternTable as Pattern } from "@/lib/latin/patterns";
import type { RuleView } from "@/lib/latin/rules";

interface Overview {
  words: LookupWord[];
  rules: RuleView[];
  patterns: Pattern[];
}

interface WordDetail {
  word: LookupWord;
  table: TableRow[];
  rules: RuleView[];
}

/** Nachschlagen (ALE-101): Formentabelle eines Wortes und eigene Regeltexte, nur mit freigeschalteter Grammatik. */
export function GrammarLookup() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<Overview>("/api/grammar/lookup")
      .then((r) => !cancelled && (setOverview(r), setError(null)))
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!overview) return <p className="text-muted-foreground">Lade …</p>;
  if (selected) return <WordView vocabId={selected} onBack={() => setSelected(null)} />;

  const q = plain(query);
  const words = q ? overview.words.filter((w) => plain(w.term).includes(q) || w.meanings.some((m) => m.toLowerCase().includes(q))) : overview.words;

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Nachschlagen</h1>
        <p className="text-sm text-muted-foreground">Formen eines Wortes und kurze Regeln – nur mit der Grammatik, die für dich schon dran war.</p>
      </div>
      {overview.words.length === 0 && overview.rules.length === 0 ? (
        <p data-testid="lookup-empty">Für dich ist noch keine Grammatik zum Nachschlagen freigeschaltet.</p>
      ) : (
        <>
          {/* ALE-102: Muster an festen Beispielwörtern, nur freigeschaltete Zeilen */}
          {overview.patterns.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Mustertabellen</CardTitle>
              </CardHeader>
              <CardContent>
                <PatternTables tables={overview.patterns} />
              </CardContent>
            </Card>
          )}
          {overview.rules.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle>Regeln</CardTitle>
              </CardHeader>
              <CardContent>
                <Rules rules={overview.rules} collapsed />
              </CardContent>
            </Card>
          )}
          {/* ALE-103: Muster und Regeln zuerst, die Wortliste darunter */}
          <Card>
            <CardHeader>
              <CardTitle>Wörter ({overview.words.length})</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <Input
                aria-label="Wort suchen"
                placeholder="Wort oder Bedeutung suchen"
                value={query}
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                className="h-11 text-base"
                onChange={(e) => setQuery(e.target.value)}
              />
              {words.length === 0 ? (
                <p className="text-sm text-muted-foreground">Kein passendes Wort.</p>
              ) : (
                <ul className="divide-y" aria-label="Wörter">
                  {words.map((w) => (
                    <li key={w.vocabId}>
                      <button type="button" className="flex min-h-11 w-full items-baseline justify-between gap-3 py-2 text-left" onClick={() => setSelected(w.vocabId)}>
                        <span className="font-medium break-words">{w.term}</span>
                        <span className="text-sm text-muted-foreground">{w.paradigm}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
          </Card>
        </>
      )}
      <Button asChild variant="secondary" className="h-11 w-full">
        <Link href="/grammatik">Zur Themenwahl</Link>
      </Button>
    </div>
  );
}

function WordView({ vocabId, onBack }: { vocabId: string; onBack: () => void }) {
  const [detail, setDetail] = useState<WordDetail | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<WordDetail>(`/api/grammar/lookup?vocabId=${encodeURIComponent(vocabId)}`)
      .then((r) => !cancelled && setDetail(r))
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [vocabId]);

  const back = (
    <Button type="button" variant="secondary" className="h-11 w-full" onClick={onBack}>
      Zurück zur Liste
    </Button>
  );
  if (error) return <ErrorMessage error={error}>{back}</ErrorMessage>;
  if (!detail) return <p className="text-muted-foreground">Lade …</p>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="break-words" data-testid="lookup-word">
            {detail.word.term}
          </CardTitle>
          <p className="text-sm text-muted-foreground break-words">
            {detail.word.meanings.join(", ")} · {detail.word.paradigm}
          </p>
        </CardHeader>
        <CardContent>
          <FormTable rows={detail.table} />
        </CardContent>
      </Card>
      {detail.rules.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Regeln zu diesem Wort</CardTitle>
          </CardHeader>
          <CardContent>
            <Rules rules={detail.rules} />
          </CardContent>
        </Card>
      )}
      {back}
    </div>
  );
}

/** Regeltexte mit Endungen und Fallen; `collapsed` klappt jede Regel ein. */
export function Rules({ rules, collapsed = false }: { rules: RuleView[]; collapsed?: boolean }) {
  return (
    <div className="space-y-3 text-sm" data-testid="rules">
      {rules.map((r) => {
        const body = (
          <>
            <p>{r.rule}</p>
            {r.notes.length > 0 && (
              <ul className="list-disc space-y-1 pl-5">
                {r.notes.map((n) => (
                  <li key={n}>{n}</li>
                ))}
              </ul>
            )}
            {r.traps.length > 0 && (
              <ul className="list-disc space-y-1 pl-5">
                {r.traps.map((t) => (
                  <li key={t}>
                    <span className="font-medium">Achtung: </span>
                    {t}
                  </li>
                ))}
              </ul>
            )}
          </>
        );
        return collapsed ? (
          <details key={r.key} className="space-y-1">
            <summary className="flex min-h-11 cursor-pointer items-center font-medium">{r.title}</summary>
            <div className="space-y-2 pb-2">{body}</div>
          </details>
        ) : (
          <section key={r.key} className="space-y-2">
            <h3 className="font-medium">{r.title}</h3>
            {body}
          </section>
        );
      })}
    </div>
  );
}
