"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api, jsonInit } from "@/lib/client";
import { describe, type FeatureKey } from "@/lib/latin/forms";
import type { GradeOutcome, Task, WordTask } from "@/lib/latin/tasks";
import { FormTable, rowsFor } from "@/components/grammar/feature-grid";
import { SortTaskView } from "@/components/grammar/sort-task";
import { LemmaTaskView } from "@/components/grammar/lemma-task";
import { SkipOnError, keepFocus, type TaskViewProps } from "@/components/grammar/task-common";
import { cn } from "@/lib/utils";

/**
 * Eine Formaufgabe (ALE-99, aus dem GrammarTrainer herausgelöst für den Heute-Mix, ALE-104): Bestimmen, Bilden,
 * Formenkette, Einordnen oder Form → Lernform. Jede Antwort bewertet der Server; die Aufgabe kennt keine Lösung.
 * Mit `key` pro Aufgabe einbinden, damit der Zustand neu beginnt.
 */
export function FormTaskView({ task, ...props }: TaskViewProps<Task>) {
  if (task.type === "sort") return <SortTaskView task={task} {...props} />;
  if (task.type === "lemma") return <LemmaTaskView task={task} {...props} />;
  return <WordTaskView task={task} {...props} />;
}

function WordTaskView({ task, onGraded, onNext, onSkip }: TaskViewProps<WordTask>) {
  const [step, setStep] = useState(0);
  const [chainForms, setChainForms] = useState<string[]>([]);
  const [chosen, setChosen] = useState<FeatureKey[]>([]);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<GradeOutcome | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [hint, setHint] = useState(false);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  // Sperre gegen doppeltes Absenden (zwei schnelle Enter vor dem Neurendern)
  const sending = useRef(false);

  useEffect(() => {
    if (result) {
      if (document.activeElement !== inputRef.current) nextButton.current?.focus();
    } else inputRef.current?.focus();
  }, [result, step]);

  const chainStep = task.type === "chain" ? task.steps[step] : null;
  const base = task.type === "chain" ? (step === 0 ? task.start : chainForms[step - 1]) : null;
  const usesInput = task.type !== "identify";

  async function submit() {
    if (sending.current) return;
    if (task.type === "identify" && chosen.length === 0) {
      setHint(true);
      return;
    }
    sending.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const key = task.type === "chain" ? task.steps[step].key : task.key;
      const answer = task.type === "identify" ? chosen : input;
      const r = await api<GradeOutcome>("/api/grammar/answer", jsonInit("POST", { vocabId: task.vocabId, taskType: task.type, skillKey: task.skillKey, key, answer }));
      setResult(r);
      onGraded(r.correct);
    } catch (e) {
      setSubmitError(e as Error);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  function reset() {
    setResult(null);
    setChosen([]);
    setInput("");
    setSubmitError(null);
    setHint(false);
  }

  function next() {
    if (task.type === "chain" && result && step < task.steps.length - 1) {
      // Nach einem Fehler geht die Kette mit der richtigen Form weiter
      setChainForms((f) => [...f.slice(0, step), String(result.solution)]);
      setStep((s) => s + 1);
      reset();
    } else onNext();
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (result) next();
    else void submit();
  }

  const toggle = (key: FeatureKey) => {
    setHint(false);
    setChosen((c) => (c.includes(key) ? c.filter((k) => k !== key) : [...c, key]));
  };
  const expectedKeys = result && Array.isArray(result.expected) ? result.expected : [];

  return (
    <Card className={cn(result && (result.correct ? "border-success" : "border-destructive"))}>
      <CardContent className="space-y-4 py-4 sm:py-6">
        <div>
          <div className="text-lg font-semibold break-words" data-testid="grammar-word">
            {task.word.term}
          </div>
          <div className="text-sm text-muted-foreground break-words">{task.word.meanings.join(", ")}</div>
        </div>

        <form onSubmit={onSubmit} className="space-y-4">
          {task.type === "identify" && (
            <>
              <p data-testid="grammar-prompt">
                Bestimme <span className="text-xl font-semibold">{task.form}</span>
                <span className="block text-sm text-muted-foreground">Tippe alle passenden Bestimmungen an.</span>
              </p>
              <div className="grid grid-cols-2 gap-2" role="group" aria-label="Bestimmungen">
                {/* nur freigeschaltete Merkmale (ALE-100), in der Reihenfolge des Rasters */}
                {rowsFor(task.chips[0] ?? task.key).flat().filter((key) => task.chips.includes(key)).map((key) => {
                  const on = chosen.includes(key);
                  const right = expectedKeys.includes(key);
                  return (
                    <Button
                      key={key}
                      type="button"
                      aria-pressed={on}
                      variant={on ? "default" : "outline"}
                      // nach dem Prüfen nicht ausgegraut (disabled), damit die Auflösung lesbar bleibt
                      aria-disabled={result ? true : undefined}
                      className={cn(
                        "h-11 text-base",
                        result && "cursor-default",
                        result && right && "border-2 border-success",
                        result && on && !right && "border-2 border-destructive",
                      )}
                      onClick={() => !result && toggle(key)}
                    >
                      {result && right && <span aria-hidden>✓ </span>}
                      {describe(key)}
                    </Button>
                  );
                })}
              </div>
            </>
          )}

          {usesInput && (
            <div className="space-y-1.5">
              <label htmlFor="grammar-input" className="block" data-testid="grammar-prompt">
                {task.type === "build" ? (
                  <>
                    Bilde <span className="font-semibold">{task.label}</span>
                  </>
                ) : (
                  <>
                    <span className="text-sm text-muted-foreground">
                      Formenkette, Schritt {step + 1} von {task.type === "chain" ? task.steps.length : 0}
                    </span>
                    <span className="block">
                      <span className="text-xl font-semibold">{base}</span> → <span className="font-semibold">{chainStep?.change}</span>
                    </span>
                  </>
                )}
              </label>
              <Input
                id="grammar-input"
                ref={inputRef}
                value={input}
                onChange={(e) => {
                  if (result) return;
                  const value = e.target.value;
                  setInput(value);
                }}
                aria-readonly={result ? true : undefined}
                enterKeyHint="go"
                autoComplete="off"
                autoCapitalize="off"
                autoCorrect="off"
                spellCheck={false}
                placeholder="ohne Längenzeichen"
                maxLength={100}
                className={cn("h-11 text-base", result && "bg-muted caret-transparent", result && (result.correct ? "border-success" : "border-destructive"))}
              />
            </div>
          )}

          {result && <Feedback result={result} task={task} />}

          {result ? (
            <Button ref={nextButton} type="submit" className="h-11 w-full" onMouseDown={keepFocus}>
              Weiter
            </Button>
          ) : (
            <Button type="submit" className="h-11 w-full" disabled={submitting} onMouseDown={keepFocus}>
              Prüfen
            </Button>
          )}
          {hint && (
            <p className="text-sm text-destructive" role="status">
              Tippe mindestens eine Bestimmung an.
            </p>
          )}
          {submitError && <SkipOnError error={submitError} onSkip={onSkip} />}
        </form>
      </CardContent>
    </Card>
  );
}

function Feedback({ result, task }: { result: GradeOutcome; task: WordTask }) {
  const solution = task.type === "identify" ? result.solution : `Richtig: ${result.solution}`;
  return (
    <div className="space-y-2" role="status" data-testid="grammar-feedback">
      <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>{result.correct ? "Richtig!" : "Leider falsch."}</p>
      {(!result.correct || task.type === "identify") && <p>{solution}</p>}
      {result.diagnosis && <p className="text-sm">{result.diagnosis}</p>}
      {result.correct ? (
        <details className="text-sm">
          <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground">Formentabelle</summary>
          <FormTable rows={result.table} />
        </details>
      ) : (
        <FormTable rows={result.table} />
      )}
    </div>
  );
}
