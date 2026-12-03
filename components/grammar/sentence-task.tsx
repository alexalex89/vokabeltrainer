"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/error-message";
import { api, jsonInit } from "@/lib/client";
import { ROLE_LABELS, ROLE_SHORT_LABELS, type Numerus, type Role, type SentenceAnswer, type SentenceOutcome, type SentenceTask } from "@/lib/latin/sentences";
import { cn } from "@/lib/utils";

/**
 * Eine Satzaufgabe (ALE-103): Wörter antippen. Prädikat finden und Numerus bestimmen, Akkusative bzw. Dative markieren
 * oder jedem Wort sein Satzglied zuordnen. Die Bewertung macht der Server; die Aufgabe kennt keine Lösung.
 * Handy: alle Tippziele mindestens 44 px hoch (h-11), Wörter und Chips umbrechen statt quer zu scrollen.
 */

const PROMPTS: Record<SentenceTask["exercise"], string> = {
  praedikat: "Tippe das Prädikat an und bestimme seinen Numerus.",
  akkusativ: "Tippe alle Akkusative an.",
  dativ: "Tippe alle Dative an.",
  satzglieder: "Ordne jedem Wort sein Satzglied zu.",
};

const NUMBER_LABELS: Record<Numerus, string> = { sg: "Singular", pl: "Plural" };

export function SentenceTaskView({ task, onGraded, onNext, onSkip }: { task: SentenceTask; onGraded: (correct: boolean) => void; onNext: () => void; onSkip: () => void }) {
  const [picked, setPicked] = useState<number[]>([]);
  const [numerus, setNumerus] = useState<Numerus | null>(null);
  const [roles, setRoles] = useState<(Role | null)[]>(() => task.words.map(() => null));
  const [result, setResult] = useState<SentenceOutcome | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const sending = useRef(false);
  const nextButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (result) nextButton.current?.focus();
  }, [result]);

  const single = task.exercise === "praedikat";
  const toggleWord = (i: number) => {
    if (result) return;
    setHint(null);
    setPicked((p) => (single ? [i] : p.includes(i) ? p.filter((x) => x !== i) : [...p, i]));
  };

  function answer(): SentenceAnswer | string {
    switch (task.exercise) {
      case "praedikat":
        if (picked.length !== 1) return "Tippe das Prädikat an.";
        if (!numerus) return "Wähle Singular oder Plural.";
        return { exercise: "praedikat", index: picked[0], numerus };
      case "akkusativ":
      case "dativ":
        if (!picked.length) return "Tippe mindestens ein Wort an.";
        return { exercise: task.exercise, indices: picked };
      case "satzglieder":
        if (roles.some((r) => r === null)) return "Ordne jedem Wort ein Satzglied zu.";
        return { exercise: "satzglieder", roles: roles as Role[] };
    }
  }

  async function submit() {
    if (sending.current) return;
    const a = answer();
    if (typeof a === "string") {
      setHint(a);
      return;
    }
    sending.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const r = await api<SentenceOutcome>(
        "/api/grammar/sentences/answer",
        jsonInit("POST", { exercise: task.exercise, words: task.words.map(({ vocabId, form }) => ({ vocabId, form })), answer: a }),
      );
      setResult(r);
      onGraded(r.correct);
    } catch (e) {
      setSubmitError(e as Error);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (result) onNext();
    else void submit();
  }

  /** Markierung nach dem Prüfen: richtig gesucht (grün), falsch angetippt (rot). */
  const target = (i: number): boolean => {
    if (!result) return false;
    const role = result.words[i].role;
    if (task.exercise === "praedikat") return role === "praedikat";
    if (task.exercise === "akkusativ") return role === "akk-objekt";
    if (task.exercise === "dativ") return role === "dat-objekt";
    return false;
  };

  return (
    <form onSubmit={onSubmit} className="space-y-4">
      <p data-testid="sentence-prompt">
        {PROMPTS[task.exercise]}
        {/* Im Lateinischen kann das Subjekt fehlen; die Übungssätze haben immer eines, sonst wären manche Sätze mehrdeutig */}
        <span className="block text-sm text-muted-foreground">In diesen Übungssätzen steht das Subjekt immer da.</span>
      </p>

      {task.exercise !== "satzglieder" ? (
        <div className="flex flex-wrap gap-2" role="group" aria-label="Satz" data-testid="sentence">
          {task.words.map((w, i) => {
            const on = picked.includes(i);
            return (
              <Button
                key={w.vocabId}
                type="button"
                aria-pressed={on}
                aria-disabled={result ? true : undefined}
                variant={on ? "default" : "outline"}
                className={cn(
                  "h-auto min-h-11 max-w-full px-3 text-lg break-all whitespace-normal",
                  result && "cursor-default",
                  result && target(i) && "border-2 border-success",
                  result && on && !target(i) && "border-2 border-destructive",
                )}
                onClick={() => toggleWord(i)}
              >
                {result && target(i) && <span aria-hidden>✓ </span>}
                {w.form}
              </Button>
            );
          })}
        </div>
      ) : (
        <ul className="space-y-3" aria-label="Satz" data-testid="sentence">
          <li className="text-lg font-semibold break-words">{task.words.map((w) => w.form).join(" ")}</li>
          {task.words.map((w, i) => (
            <li key={w.vocabId} className="space-y-1.5">
              <div className="font-medium break-words" id={`word-${i}`}>
                {w.form}
              </div>
              <div className="grid grid-cols-2 gap-2" role="group" aria-labelledby={`word-${i}`}>
                {task.roles.map((r) => {
                  const on = roles[i] === r;
                  const right = result?.words[i].role === r;
                  return (
                    <Button
                      key={r}
                      type="button"
                      aria-pressed={on}
                      aria-label={ROLE_LABELS[r]}
                      aria-disabled={result ? true : undefined}
                      variant={on ? "default" : "outline"}
                      className={cn(
                        "h-11 min-w-0 px-2 text-base",
                        result && "cursor-default",
                        result && right && "border-2 border-success",
                        result && on && !right && "border-2 border-destructive",
                      )}
                      onClick={() => {
                        if (result) return;
                        setHint(null);
                        setRoles((rs) => rs.map((x, j) => (j === i ? r : x)));
                      }}
                    >
                      {result && right && <span aria-hidden>✓ </span>}
                      {ROLE_SHORT_LABELS[r]}
                    </Button>
                  );
                })}
              </div>
            </li>
          ))}
        </ul>
      )}

      {single && (
        <div className="grid grid-cols-2 gap-2" role="group" aria-label="Numerus">
          {(["sg", "pl"] as const).map((n) => (
            <Button
              key={n}
              type="button"
              aria-pressed={numerus === n}
              aria-disabled={result ? true : undefined}
              variant={numerus === n ? "default" : "outline"}
              className={cn("h-11 text-base", result && "cursor-default")}
              onClick={() => {
                if (result) return;
                setHint(null);
                setNumerus(n);
              }}
            >
              {NUMBER_LABELS[n]}
            </Button>
          ))}
        </div>
      )}

      <details className="text-sm">
        <summary className="inline-flex min-h-11 cursor-pointer items-center text-muted-foreground">Wörter</summary>
        <ul className="space-y-1">
          {task.words.map((w) => (
            <li key={w.vocabId} className="break-words">
              <span className="font-medium">{w.term}</span>: {w.meanings.join(", ")}
            </li>
          ))}
        </ul>
      </details>

      {result && (
        <div className="space-y-2" role="status" data-testid="sentence-feedback">
          <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>{result.correct ? "Richtig!" : "Leider falsch."}</p>
          <p>{result.solution}</p>
          <ul className="text-sm" data-testid="sentence-analysis">
            {result.words.map((w, i) => (
              <li key={i} className="break-words">
                <span className="font-medium">{w.form}</span>: {ROLE_LABELS[w.role]} ({w.analysis})
              </li>
            ))}
          </ul>
        </div>
      )}

      {result ? (
        <Button ref={nextButton} type="submit" className="h-11 w-full">
          Weiter
        </Button>
      ) : (
        <Button type="submit" className="h-11 w-full" disabled={submitting}>
          Prüfen
        </Button>
      )}
      {hint && (
        <p className="text-sm text-destructive" role="status">
          {hint}
        </p>
      )}
      {submitError && (
        <ErrorMessage error={submitError}>
          <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onSkip}>
            Aufgabe überspringen
          </Button>
        </ErrorMessage>
      )}
    </form>
  );
}
