"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, jsonInit } from "@/lib/client";
import type { PracticeCard } from "@/lib/practice";
import type { FieldResult } from "@/lib/grading";
import { FIELD_LABELS, GENERA, WORD_TYPE_LABELS, type FieldName, type Language, type Mode, type WordType } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AnswerResult {
  correct: boolean;
  box: number;
  fields: FieldResult[];
  solution: { example: string | null };
}

const MODE_TITLES: Record<Mode, string> = { leitner: "Lernen", test: "Testmodus", errors: "Fehlerliste" };

export function PracticeSession({ language, mode, lessonId }: { language: Language; mode: Mode; lessonId?: string }) {
  const [cards, setCards] = useState<PracticeCard[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Partial<Record<FieldName, string>>>({});
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [reload, setReload] = useState(0);
  const firstInput = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const qs = new URLSearchParams({ language, mode, ...(lessonId ? { lessonId } : {}) });
    api<{ cards: PracticeCard[] }>(`/api/practice?${qs}`)
      .then((r) => {
        setCards(r.cards);
        setIndex(0);
        setStats({ correct: 0, wrong: 0 });
      })
      .catch((e: Error) => setError(e.message));
  }, [language, mode, lessonId, reload]);

  useEffect(() => {
    if (result) nextButton.current?.focus();
    else firstInput.current?.focus();
  }, [result, index, cards]);

  if (error) return <p className="text-destructive">{error}</p>;
  if (!cards) return <p className="text-muted-foreground">Lade …</p>;

  const card = cards[index];
  if (!card) {
    return (
      <Card>
        <CardContent className="space-y-4 py-6">
          {cards.length === 0 ? (
            <p>{mode === "errors" ? "Die Fehlerliste ist leer – super!" : "Gerade ist nichts fällig. Komm später wieder!"}</p>
          ) : (
            <p className="text-lg">
              Fertig! {stats.correct} von {cards.length} richtig.
            </p>
          )}
          <div className="flex gap-2">
            {cards.length > 0 && <Button onClick={() => { setCards(null); setReload((r) => r + 1); }}>Nochmal</Button>}
            <Button asChild variant="outline">
              <Link href="/">Zur Übersicht</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (result) return next();
    if (submitting) return;
    setSubmitting(true);
    try {
      const r = await api<AnswerResult>("/api/practice/answer", jsonInit("POST", { vocabId: card.id, mode, answers }));
      setResult(r);
      setStats((s) => (r.correct ? { ...s, correct: s.correct + 1 } : { ...s, wrong: s.wrong + 1 }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    setResult(null);
    setAnswers({});
    setIndex((i) => i + 1);
  }

  const fieldResult = (name: FieldName) => result?.fields.find((f) => f.name === name);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{MODE_TITLES[mode]}</span>
        <span>
          {index + 1} / {cards.length} · ✓ {stats.correct} · ✗ {stats.wrong}
        </span>
      </div>

      <Card>
        <CardContent className="space-y-5 py-6">
          <div>
            <div className="text-xs text-muted-foreground">
              {card.lessonName}
              {card.wordType !== "other" && ` · ${WORD_TYPE_LABELS[card.wordType as WordType] ?? ""}`}
            </div>
            <div className="mt-1 text-2xl font-semibold break-words" data-testid="prompt">
              {card.prompt}
            </div>
          </div>

          <form onSubmit={submit} className="space-y-4">
            {card.fields.map((name, i) => {
              const fr = fieldResult(name);
              return (
                <div key={name} className="space-y-1.5">
                  <Label htmlFor={`f-${name}`}>{FIELD_LABELS[name]}</Label>
                  {name === "genus" ? (
                    <div className="flex gap-2" role="radiogroup" aria-label="Genus">
                      {GENERA.map((g) => (
                        <Button
                          key={g}
                          type="button"
                          role="radio"
                          aria-checked={answers.genus === g}
                          variant={answers.genus === g ? "default" : "outline"}
                          disabled={!!result}
                          onClick={() => setAnswers((a) => ({ ...a, genus: g }))}
                        >
                          {g}
                        </Button>
                      ))}
                    </div>
                  ) : (
                    <Input
                      id={`f-${name}`}
                      ref={i === 0 ? firstInput : undefined}
                      value={answers[name] ?? ""}
                      onChange={(e) => setAnswers((a) => ({ ...a, [name]: e.target.value }))}
                      readOnly={!!result}
                      autoComplete="off"
                      autoCapitalize="off"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder={name === "stemForms" ? "Formen mit Komma trennen" : undefined}
                      className={cn(fr && (fr.correct ? "border-success" : "border-destructive"))}
                    />
                  )}
                  {fr && <FieldFeedback result={fr} />}
                </div>
              );
            })}

            {result ? (
              <div className="space-y-3">
                <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>
                  {result.correct ? "Richtig!" : "Leider falsch."}
                  {mode === "leitner" && <span className="ml-2 text-sm font-normal text-muted-foreground">→ Fach {result.box}</span>}
                </p>
                {result.solution.example && <p className="text-sm italic text-muted-foreground">{result.solution.example}</p>}
                <Button ref={nextButton} type="submit" className="w-full">
                  Weiter
                </Button>
              </div>
            ) : (
              <Button type="submit" className="w-full" disabled={submitting}>
                Prüfen
              </Button>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function FieldFeedback({ result }: { result: FieldResult }) {
  if (result.correct && !result.typo) return <p className="text-sm text-success">✓</p>;
  if (result.correct) return <p className="text-sm text-success">Fast richtig – richtig geschrieben: {result.expected}</p>;
  return <p className="text-sm text-destructive">Richtig wäre: {result.expected}</p>;
}
