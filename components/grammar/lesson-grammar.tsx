"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { FormTable, LOOKUP_HREF, topicHref } from "@/components/grammar/grammar-trainer";
import { Rules } from "@/components/grammar/grammar-lookup";
import { PatternTables } from "@/components/grammar/pattern-table";
import { api } from "@/lib/client";
import { isVerbParadigm } from "@/lib/latin/forms";
import { TOPIC_LABELS } from "@/lib/latin/tasks";
import type { LessonExample, LessonGrammar as LessonGrammarData } from "@/lib/latin/grammar-api";
import type { PatternTable } from "@/lib/latin/patterns";

export const NO_SKILLS_MESSAGE = "Für diese Lektion ist noch keine Grammatik eingetragen.";
export const NOTHING_NEW_MESSAGE = "Diese Lektion wiederholt Grammatik aus früheren Lektionen.";
export const NO_TABLES_MESSAGE = "Diese Lektion bringt dazu keine neuen Tabellen.";

/** ALE-106: Tabellen stehen nicht auf der Übersicht, sondern hinter je einem Link pro Art. */
export const TABLE_KINDS = ["deklination", "konjugation"] as const;
export type TableKind = (typeof TABLE_KINDS)[number];

export function isTableKind(v: string | null): v is TableKind {
  return (TABLE_KINDS as readonly (string | null)[]).includes(v);
}

const KIND_LABELS: Record<TableKind, string> = { deklination: "Deklination (Nomen)", konjugation: "Konjugation (Verben)" };

const lessonHref = (lessonId: string, kind?: TableKind) =>
  `/grammatik/lektion?lessonId=${encodeURIComponent(lessonId)}${kind ? `&tabellen=${kind}` : ""}`;

function tablesOf(data: LessonGrammarData, kind: TableKind): { tables: PatternTable[]; examples: LessonExample[] } {
  const verbs = kind === "konjugation";
  return {
    tables: data.tables.filter((t) => isVerbParadigm(t.paradigm) === verbs),
    examples: data.examples.filter((e) => (e.kind === "verb") === verbs),
  };
}

const linkClass = "inline-flex min-h-11 items-center underline";

/**
 * Grammatik einer Lektion einprägen (ALE-102): neue Regeln und „Jetzt üben“; Mustertabellen mit „neu“ und Beispielwörter
 * stehen seit ALE-106 je Art hinter „Deklination (Nomen)“ bzw. „Konjugation (Verben)“ (`tables`).
 */
export function LessonGrammar({ lessonId, tables }: { lessonId: string; tables?: TableKind }) {
  const [data, setData] = useState<LessonGrammarData | null>(null);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<LessonGrammarData>(`/api/grammar/lesson?lessonId=${encodeURIComponent(lessonId)}`)
      .then((r) => !cancelled && (setData(r), setError(null)))
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [lessonId]);

  const links = (
    <div className="flex flex-wrap gap-x-4">
      <Link href="/" className={linkClass}>
        Zur Startseite
      </Link>
      <Link href={LOOKUP_HREF} className={linkClass}>
        Nachschlagen
      </Link>
    </div>
  );
  if (error) return <ErrorMessage error={error}>{links}</ErrorMessage>;
  if (!data) return <p className="text-muted-foreground">Lade …</p>;

  if (tables) return <LessonTables data={data} lessonId={lessonId} kind={tables} links={links} />;

  const kinds = TABLE_KINDS.filter((k) => {
    const of = tablesOf(data, k);
    return of.tables.length > 0 || of.examples.length > 0;
  });
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold break-words">Grammatik – {data.lesson.name}</h1>
        <p className="text-sm text-muted-foreground break-words">{data.lesson.textbookName} · was diese Lektion neu einführt</p>
      </div>
      {kinds.length > 0 && (
        <nav aria-label="Tabellen" className={kinds.length > 1 ? "grid gap-2 sm:grid-cols-2" : "grid gap-2"}>
          {kinds.map((k) => (
            <Button key={k} asChild variant="secondary" className="h-11 w-full md:h-9">
              <Link href={lessonHref(lessonId, k)}>{KIND_LABELS[k]}</Link>
            </Button>
          ))}
        </nav>
      )}
      {data.reason === "no-skills" && <p data-testid="lesson-grammar-hint">{NO_SKILLS_MESSAGE}</p>}
      {data.reason === "nothing-new" && <p data-testid="lesson-grammar-hint">{NOTHING_NEW_MESSAGE}</p>}
      {data.skills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Regeln</CardTitle>
          </CardHeader>
          <CardContent>
            <Rules rules={data.skills} />
          </CardContent>
        </Card>
      )}
      {data.topics.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Jetzt üben</CardTitle>
          </CardHeader>
          <CardContent className="space-y-2">
            {data.topics.map((t) => (
              <Button key={t} asChild className="h-11 w-full md:h-9">
                <Link href={topicHref(t)}>Jetzt üben: {TOPIC_LABELS[t]}</Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      )}
      {links}
    </div>
  );
}

/** ALE-106: Mustertabellen und Beispielwörter einer Art – Inhalt und „neu“ wie zuvor auf der Übersicht. */
function LessonTables({ data, lessonId, kind, links }: { data: LessonGrammarData; lessonId: string; kind: TableKind; links: ReactNode }) {
  const { tables, examples } = tablesOf(data, kind);
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold break-words">
          {KIND_LABELS[kind]} – {data.lesson.name}
        </h1>
        <p className="text-sm text-muted-foreground break-words">{data.lesson.textbookName} · was diese Lektion neu einführt</p>
      </div>
      {tables.length === 0 && examples.length === 0 && <p data-testid="lesson-grammar-hint">{NO_TABLES_MESSAGE}</p>}
      {tables.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Mustertabellen</CardTitle>
          </CardHeader>
          <CardContent>
            <PatternTables tables={tables} />
          </CardContent>
        </Card>
      )}
      {examples.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Wörter aus der Lektion</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {examples.map((e) => (
              <section key={e.vocabId} className="space-y-1" data-testid="lesson-example">
                <h3 className="font-medium break-words">{e.term}</h3>
                <p className="text-sm text-muted-foreground break-words">
                  {e.meanings.join(", ")} · {e.paradigm}
                </p>
                <FormTable rows={e.table} />
              </section>
            ))}
          </CardContent>
        </Card>
      )}
      <Button asChild variant="secondary" className="h-11 w-full md:h-9">
        <Link href={lessonHref(lessonId)}>Zurück zur Grammatik</Link>
      </Button>
      {links}
    </div>
  );
}
