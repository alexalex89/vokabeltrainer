"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, jsonInit } from "@/lib/client";
import type { LemmaChoice, LemmaOutcome, LemmaTask } from "@/lib/latin/tasks";
import { FormTable } from "@/components/grammar/feature-grid";
import { SkipOnError, wrapChip, type TaskViewProps } from "@/components/grammar/task-common";
import { cn } from "@/lib/utils";

/**
 * Form → Lernform (ALE-104): zur Form die Lernform und die Bedeutung per Chips wählen (je eine). Lange Bedeutungen
 * brechen im Chip um; alle Tippziele mindestens 44 px.
 */
export function LemmaTaskView({ task, onGraded, onNext, onSkip }: TaskViewProps<LemmaTask>) {
  const [lemma, setLemma] = useState<string | null>(null);
  const [meaning, setMeaning] = useState<string | null>(null);
  const [result, setResult] = useState<LemmaOutcome | null>(null);
  const [hint, setHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const sending = useRef(false);
  const nextButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (result) nextButton.current?.focus();
  }, [result]);

  async function submit() {
    if (sending.current) return;
    if (!lemma || !meaning) {
      setHint(true);
      return;
    }
    sending.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const body = { skillKey: task.skillKey, form: task.form, candidates: task.lemmas.map((l) => l.vocabId), lemma, meaning };
      const r = await api<LemmaOutcome>("/api/grammar/lemma/answer", jsonInit("POST", body));
      setResult(r);
      onGraded(r.correct);
    } catch (e) {
      setSubmitError(e as Error);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  const group = (label: string, choices: LemmaChoice[], value: string | null, set: (id: string) => void) => (
    <div className="space-y-1.5">
      <div className="text-sm text-muted-foreground">{label}</div>
      <div className="grid gap-2 sm:grid-cols-2" role="radiogroup" aria-label={label}>
        {choices.map((c) => {
          const on = value === c.vocabId;
          const right = !!result?.expected.includes(c.vocabId);
          return (
            <Button
              key={c.vocabId}
              type="button"
              role="radio"
              aria-checked={on}
              aria-disabled={result ? true : undefined}
              variant={on ? "default" : "outline"}
              className={cn(wrapChip, "justify-start text-left", result && "cursor-default", result && right && "border-2 border-success", result && on && !right && "border-2 border-destructive")}
              onClick={() => {
                if (result) return;
                setHint(false);
                set(c.vocabId);
              }}
            >
              {result && right && <span aria-hidden>✓ </span>}
              {c.text}
            </Button>
          );
        })}
      </div>
    </div>
  );

  return (
    <Card className={cn(result && (result.correct ? "border-success" : "border-destructive"))}>
      <CardContent className="space-y-4 py-4 sm:py-6">
        <p data-testid="grammar-prompt">
          Zu welchem Wort gehört <span className="text-xl font-semibold break-words">{task.form}</span>?
          <span className="block text-sm text-muted-foreground">Wähle die Lernform und die Bedeutung.</span>
        </p>
        {group("Lernform", task.lemmas, lemma, setLemma)}
        {group("Bedeutung", task.meanings, meaning, setMeaning)}

        {result && (
          <div className="space-y-2" role="status" data-testid="grammar-feedback">
            <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>{result.correct ? "Richtig!" : "Leider falsch."}</p>
            <p className="break-words">{result.solution}</p>
            <FormTable rows={result.table} />
          </div>
        )}

        {result ? (
          <Button ref={nextButton} type="button" className="h-11 w-full" onClick={onNext}>
            Weiter
          </Button>
        ) : (
          <Button type="button" className="h-11 w-full" disabled={submitting} onClick={() => void submit()}>
            Prüfen
          </Button>
        )}
        {hint && (
          <p className="text-sm text-destructive" role="status">
            Wähle eine Lernform und eine Bedeutung.
          </p>
        )}
        {submitError && <SkipOnError error={submitError} onSkip={onSkip} />}
      </CardContent>
    </Card>
  );
}
