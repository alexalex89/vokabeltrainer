"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ErrorMessage } from "@/components/error-message";
import { api, jsonInit } from "@/lib/client";
import { describe, isVerbKey, type FeatureKey, type TableRow } from "@/lib/latin/forms";
import { TOPICS, TOPIC_LABELS, type GradeOutcome, type Task, type Topic } from "@/lib/latin/tasks";
import { SENTENCE_EXERCISES, SENTENCE_EXERCISE_LABELS, isSentenceExercise, type SentenceExercise, type SentenceTask } from "@/lib/latin/sentences";
import { SentenceTaskView } from "@/components/grammar/sentence-task";
import { cn } from "@/lib/utils";

/** Knöpfe nehmen beim Antippen keinen Fokus: das Textfeld behält ihn, die Bildschirmtastatur bleibt offen. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export const QUICK_TOPICS: readonly Topic[] = ["dativ", "esse-posse"];

/** „Fällige Grammatik“ (ALE-101): Runde aus fälligen bzw. schwachen Fertigkeiten statt eines Themas. */
export const DUE = "faellig";
/** Satzübung (ALE-103) als Trainer-Thema, z. B. "satz:akkusativ" (Link: /grammatik?satz=akkusativ). */
export type SentenceTopic = `satz:${SentenceExercise}`;
export type TrainerTopic = Topic | typeof DUE | SentenceTopic;
export const sentenceTopic = (e: SentenceExercise): SentenceTopic => `satz:${e}`;
const exerciseOf = (topic: TrainerTopic): SentenceExercise | null => {
  const e = topic.startsWith("satz:") ? topic.slice(5) : null;
  return isSentenceExercise(e) ? e : null;
};
export const DUE_LABEL = "Fällige Grammatik";
export const LOOKUP_HREF = "/grammatik/nachschlagen";

export const topicHref = (topic: TrainerTopic) => {
  const e = exerciseOf(topic);
  return e ? `/grammatik?satz=${e}` : `/grammatik?topic=${topic}`;
};
const topicLabel = (topic: TrainerTopic) => {
  const e = exerciseOf(topic);
  return e ? SENTENCE_EXERCISE_LABELS[e] : topic === DUE ? DUE_LABEL : TOPIC_LABELS[topic as Topic];
};
const tasksUrl = (topic: TrainerTopic) => {
  const e = exerciseOf(topic);
  if (e) return `/api/grammar/sentences?exercise=${e}`;
  return topic === DUE ? "/api/grammar/due" : `/api/grammar/tasks?topic=${topic}`;
};

/** Für den Benutzer freigeschaltete Themen (ALE-100) und Satzübungen (ALE-103); null solange geladen wird. */
export function useGrammarTopics(enabled = true): { topics: Topic[] | null; sentences: SentenceExercise[]; error: Error | null } {
  const [topics, setTopics] = useState<Topic[] | null>(null);
  const [sentences, setSentences] = useState<SentenceExercise[]>([]);
  const [error, setError] = useState<Error | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    api<{ topics: Topic[]; sentences?: SentenceExercise[] }>("/api/grammar/topics")
      .then((r) => !cancelled && (setTopics(r.topics), setSentences(r.sentences ?? []), setError(null)))
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [enabled]);
  return { topics, sentences, error };
}

export const NO_GRAMMAR_MESSAGE = "Für dich ist noch keine Grammatik freigeschaltet. Sobald eine passende Lektion freigegeben ist, geht es los.";

/** Themenwahl (ALE-99): oben Schnellstart, darunter alle freigeschalteten Themen (ALE-100). */
export function GrammarTopics() {
  const { topics, sentences, error } = useGrammarTopics();
  if (error) return <ErrorMessage error={error} />;
  if (!topics) return <p className="text-muted-foreground">Lade …</p>;
  const quick = QUICK_TOPICS.filter((t) => topics.includes(t));
  const anything = topics.length > 0 || sentences.length > 0;
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-xl font-semibold">Latein: Grammatik üben</h1>
        <p className="text-sm text-muted-foreground">Formen bestimmen, bilden und umformen, Sätze verstehen – mit den Wörtern und der Grammatik deiner freigegebenen Lektionen.</p>
      </div>
      {!anything && <p data-testid="no-grammar">{NO_GRAMMAR_MESSAGE}</p>}
      {anything && (
        <Card>
          <CardHeader>
            <CardTitle>Wiederholen</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2">
            {/* ALE-101: was fällig oder schwach ist, wählt die App */}
            <Button asChild className="h-14 text-base">
              <Link href={topicHref(DUE)}>{DUE_LABEL}</Link>
            </Button>
            <Button asChild variant="secondary" className="h-11">
              <Link href={LOOKUP_HREF}>Nachschlagen: Formen und Regeln</Link>
            </Button>
          </CardContent>
        </Card>
      )}
      {quick.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Schnellstart</CardTitle>
          </CardHeader>
          <CardContent className="grid grid-cols-2 gap-2">
            {quick.map((t) => (
              <Button key={t} asChild className="h-14 text-base">
                <Link href={topicHref(t)}>{TOPIC_LABELS[t]}</Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      )}
      {topics.length > 0 && (
      <Card>
        <CardHeader>
          <CardTitle>Alle Themen</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-2">
          {TOPICS.filter((t) => topics.includes(t)).map((t) => (
            <Button key={t} asChild variant="secondary" className="h-11 justify-start">
              <Link href={topicHref(t)}>{TOPIC_LABELS[t]}</Link>
            </Button>
          ))}
        </CardContent>
      </Card>
      )}
      {/* ALE-103: Satzlehre mit Mustersätzen */}
      {sentences.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>Sätze verstehen</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-2" data-testid="sentence-exercises">
            {SENTENCE_EXERCISES.filter((e) => sentences.includes(e)).map((e) => (
              <Button key={e} asChild variant="secondary" className="h-11 justify-start">
                <Link href={topicHref(sentenceTopic(e))}>{SENTENCE_EXERCISE_LABELS[e]}</Link>
              </Button>
            ))}
          </CardContent>
        </Card>
      )}
    </div>
  );
}

const VERB_ROWS: [FeatureKey, FeatureKey][] = [
  ["1sg", "1pl"],
  ["2sg", "2pl"],
  ["3sg", "3pl"],
];
const NOUN_ROWS: [FeatureKey, FeatureKey][] = [
  ["nom.sg", "nom.pl"],
  ["akk.sg", "akk.pl"],
  ["dat.sg", "dat.pl"],
];
const rowsFor = (key: FeatureKey) => (isVerbKey(key) ? VERB_ROWS : NOUN_ROWS);
const rowLabel = (key: FeatureKey) => describe(key).replace(/ (Sg|Pl)\.$/, "");

/** Warum eine Runde leer ist (ALE-100: Thema gesperrt; ALE-101: nichts fällig bzw. keine Wörter). */
type EmptyReason = "locked" | "nothing-due" | "no-words" | null;

/** Eine Runde Aufgaben zu einem Thema oder aus der fälligen Grammatik (ALE-101); jede Antwort bewertet der Server. */
export function GrammarTrainer({ topic }: { topic: TrainerTopic }) {
  const [tasks, setTasks] = useState<(Task | SentenceTask)[] | null>(null);
  const [empty, setEmpty] = useState<EmptyReason>(null);
  const [error, setError] = useState<Error | null>(null);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const [index, setIndex] = useState(0);
  const [step, setStep] = useState(0);
  const [chainForms, setChainForms] = useState<string[]>([]);
  const [chosen, setChosen] = useState<FeatureKey[]>([]);
  const [input, setInput] = useState("");
  const [result, setResult] = useState<GradeOutcome | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [hint, setHint] = useState(false);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [reload, setReload] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  // Sperre gegen doppeltes Absenden (zwei schnelle Enter vor dem Neurendern)
  const sending = useRef(false);

  useEffect(() => {
    let cancelled = false;
    api<{ tasks: (Task | SentenceTask)[]; locked?: boolean; reason?: "nothing-due" | "no-words" }>(tasksUrl(topic))
      .then((r) => {
        if (cancelled) return;
        setTasks(r.tasks);
        setEmpty(r.locked ? "locked" : (r.reason ?? null));
        setIndex(0);
        setStep(0);
        setChainForms([]);
        setStats({ correct: 0, wrong: 0 });
      })
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [topic, reload]);

  const task = tasks?.[index];
  useEffect(() => {
    if (result) {
      if (document.activeElement !== inputRef.current) nextButton.current?.focus();
    } else inputRef.current?.focus();
  }, [result, index, step]);

  if (error) return <ErrorMessage error={error} />;
  if (!tasks) return <p className="text-muted-foreground">Lade …</p>;

  if (tasks.length === 0) {
    return (
      <div className="space-y-3">
        <p data-testid="grammar-empty">{emptyMessage(topic, empty)}</p>
        <Button asChild variant="secondary" className="h-11">
          <Link href="/grammatik">Anderes Thema</Link>
        </Button>
      </div>
    );
  }

  if (!task) {
    const total = stats.correct + stats.wrong;
    return (
      <div className="space-y-4">
        <p className="text-lg" data-testid="grammar-score">
          <span className="text-3xl font-semibold">{stats.correct}</span> von {total} Antworten richtig
          <span className="block text-sm text-muted-foreground">Bei der Formenkette zählt jeder Schritt einzeln.</span>
        </p>
        <div className="grid gap-2 sm:grid-cols-2">
          <Button
            className="h-11"
            onClick={() => {
              setTasks(null);
              setError(null);
              setReload((r) => r + 1);
            }}
          >
            Nochmal {topicLabel(topic)}
          </Button>
          <Button asChild variant="secondary" className="h-11">
            <Link href="/grammatik">Anderes Thema</Link>
          </Button>
        </div>
      </div>
    );
  }

  const header = (
    <div className="flex items-center justify-between text-sm text-muted-foreground">
      <span>{topicLabel(topic)}</span>
      <span>
        {index + 1} / {tasks.length} · ✓ {stats.correct} · ✗ {stats.wrong}
      </span>
    </div>
  );

  // ALE-103: Satzaufgabe (aus einer Satzübung oder der fälligen Grammatik)
  if (task.type === "sentence") {
    return (
      <div className="space-y-4">
        {header}
        <Card>
          <CardContent className="py-4 sm:py-6">
            <SentenceTaskView
              key={`${index}-${task.id}`}
              task={task}
              onGraded={(correct) => setStats((s) => (correct ? { ...s, correct: s.correct + 1 } : { ...s, wrong: s.wrong + 1 }))}
              onNext={() => setIndex((i) => i + 1)}
              onSkip={() => setIndex((i) => i + 1)}
            />
          </CardContent>
        </Card>
      </div>
    );
  }

  const chainStep = task.type === "chain" ? task.steps[step] : null;
  const base = task.type === "chain" ? (step === 0 ? task.start : chainForms[step - 1]) : null;
  const usesInput = task.type !== "identify";

  async function submit() {
    if (!task || task.type === "sentence" || sending.current) return;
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
      setStats((s) => (r.correct ? { ...s, correct: s.correct + 1 } : { ...s, wrong: s.wrong + 1 }));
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

  /** Nächste Aufgabe, auch mitten in einer Kette (z. B. wenn das Wort nicht mehr geübt wird). */
  function skip() {
    setIndex((i) => i + 1);
    setStep(0);
    setChainForms([]);
    reset();
  }

  function next() {
    if (!task) return;
    if (task.type === "chain" && result && step < task.steps.length - 1) {
      // Nach einem Fehler geht die Kette mit der richtigen Form weiter
      setChainForms((f) => [...f.slice(0, step), String(result.solution)]);
      setStep((s) => s + 1);
      reset();
    } else skip();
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
    <div className="space-y-4">
      {header}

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
                        Formenkette, Schritt {step + 1} von {task.steps.length}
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
            {submitError && (
              <ErrorMessage error={submitError}>
                <Button type="button" variant="outline" className="h-11 md:h-9" onClick={skip}>
                  Aufgabe überspringen
                </Button>
              </ErrorMessage>
            )}
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

function emptyMessage(topic: TrainerTopic, reason: EmptyReason): string {
  const exercise = exerciseOf(topic);
  if (exercise) {
    const label = SENTENCE_EXERCISE_LABELS[exercise];
    return reason === "locked"
      ? `„${label}“ ist für dich noch nicht freigeschaltet. Es kommt mit einer späteren Lektion.`
      : `Für „${label}“ lassen sich aus deinen freigegebenen Latein-Wörtern noch keine Sätze bilden. Mit der nächsten Lektion kommen mehr Wörter dazu.`;
  }
  if (topic === DUE) {
    return reason === "nothing-due"
      ? "Gerade ist keine Grammatik fällig – gut gemacht! Übe ein Thema oder schau morgen wieder rein."
      : "Für dich gibt es noch keine Grammatik zum Wiederholen. Sobald eine passende Lektion freigeschaltet ist, geht es los.";
  }
  return reason === "locked"
    ? `„${TOPIC_LABELS[topic as Topic]}“ ist für dich noch nicht freigeschaltet. Es kommt mit einer späteren Lektion.`
    : `Für „${TOPIC_LABELS[topic as Topic]}“ gibt es in deinen freigegebenen Latein-Lektionen noch keine Wörter zum Üben. Sobald eine passende Lektion freigeschaltet ist, geht es los.`;
}

function Feedback({ result, task }: { result: GradeOutcome; task: Task }) {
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

/** Formentabelle des Wortes: Zeilen Person bzw. Kasus, Spalten Sg./Pl. (Pluralwörter nur Pl.; nur freigeschaltete Zeilen, ALE-100). */
export function FormTable({ rows }: { rows: TableRow[] }) {
  return <FeatureGrid rows={rows} cell={(r) => r.form} testId="form-table" />;
}

/** Markierung „neu“ als Text, nicht nur als Farbe – lesbar in beiden Designs und ohne Farbsehen (ALE-102). */
export function NewBadge() {
  return <span className="ml-1 rounded bg-primary px-1 text-xs font-medium text-primary-foreground">neu</span>;
}

/**
 * Raster der Formen- und Mustertabellen (ALE-102): Zeilen Person bzw. Kasus, Spalten Sg./Pl., Sg. nur wenn vorhanden.
 * `marked` hebt eine Zeile mit „neu“ hervor. Drei Spalten ohne feste Breiten, damit es auf dem Handy ohne Querscrollen passt.
 */
export function FeatureGrid<R extends { key: FeatureKey }>({
  rows,
  cell,
  marked,
  testId,
}: {
  rows: readonly R[];
  cell: (row: R) => React.ReactNode;
  marked?: (row: R) => boolean;
  testId?: string;
}) {
  if (!rows.length) return null;
  const byKey = new Map(rows.map((r) => [r.key, r]));
  const grid = rowsFor(rows[0].key).filter(([sg, pl]) => byKey.has(sg) || byKey.has(pl));
  const hasSg = grid.some(([sg]) => byKey.has(sg));
  const show = (key: FeatureKey) => {
    const row = byKey.get(key);
    return row && cell(row);
  };
  return (
    <table className="w-full text-sm" data-testid={testId}>
      <thead>
        <tr className="text-left text-muted-foreground">
          <th className="py-1 font-normal" />
          {hasSg && <th className="py-1 font-normal">Sg.</th>}
          <th className="py-1 font-normal">Pl.</th>
        </tr>
      </thead>
      <tbody>
        {grid.map(([sg, pl]) => {
          const isNew = !!marked && [byKey.get(sg), byKey.get(pl)].some((r) => r && marked(r));
          return (
            <tr key={sg} className={cn("border-t", isNew && "bg-muted")} data-new={isNew || undefined}>
              <th className="py-1 pr-2 text-left font-normal text-muted-foreground">
                {rowLabel(sg)}
                {isNew && <NewBadge />}
              </th>
              {hasSg && <td className="py-1 pr-2">{show(sg)}</td>}
              <td className="py-1">{show(pl)}</td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}
