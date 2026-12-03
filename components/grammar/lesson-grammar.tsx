"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { FormTable, LOOKUP_HREF, topicHref } from "@/components/grammar/grammar-trainer";
import { Rules } from "@/components/grammar/grammar-lookup";
import { PatternTables } from "@/components/grammar/pattern-table";
import { api } from "@/lib/client";
import { TOPIC_LABELS } from "@/lib/latin/tasks";
import type { LessonGrammar as LessonGrammarData } from "@/lib/latin/grammar-api";

export const NO_SKILLS_MESSAGE = "Für diese Lektion ist noch keine Grammatik eingetragen.";
export const NOTHING_NEW_MESSAGE = "Diese Lektion wiederholt Grammatik aus früheren Lektionen.";

const linkClass = "inline-flex min-h-11 items-center underline";

/** Grammatik einer Lektion einprägen (ALE-102): neue Regeln, Mustertabellen mit „neu“, Beispielwörter und „Jetzt üben“. */
export function LessonGrammar({ lessonId }: { lessonId: string }) {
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

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold break-words">Grammatik – {data.lesson.name}</h1>
        <p className="text-sm text-muted-foreground break-words">{data.lesson.textbookName} · was diese Lektion neu einführt</p>
      </div>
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
      {data.tables.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Mustertabellen</CardTitle>
          </CardHeader>
          <CardContent>
            <PatternTables tables={data.tables} />
          </CardContent>
        </Card>
      )}
      {data.examples.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Wörter aus der Lektion</CardTitle>
          </CardHeader>
          <CardContent className="space-y-5">
            {data.examples.map((e) => (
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
