"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { api } from "@/lib/client";
import { TOPICS, TOPIC_LABELS, type Task, type Topic } from "@/lib/latin/tasks";
import { SENTENCE_EXERCISES, SENTENCE_EXERCISE_LABELS, isSentenceExercise, type SentenceExercise, type SentenceTask } from "@/lib/latin/sentences";
import { SentenceTaskView } from "@/components/grammar/sentence-task";
import { FormTaskView } from "@/components/grammar/form-task";
import type { TaskViewProps } from "@/components/grammar/task-common";

export { FeatureGrid, FormTable, NewBadge } from "@/components/grammar/feature-grid";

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

/** Warum eine Runde leer ist (ALE-100: Thema gesperrt; ALE-101: nichts fällig bzw. keine Wörter). */
type EmptyReason = "locked" | "nothing-due" | "no-words" | null;

/** Eine Runde Aufgaben zu einem Thema oder aus der fälligen Grammatik (ALE-101); jede Antwort bewertet der Server. */
export function GrammarTrainer({ topic }: { topic: TrainerTopic }) {
  const [tasks, setTasks] = useState<(Task | SentenceTask)[] | null>(null);
  const [empty, setEmpty] = useState<EmptyReason>(null);
  const [error, setError] = useState<Error | null>(null);
  const [index, setIndex] = useState(0);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [reload, setReload] = useState(0);

  useEffect(() => {
    let cancelled = false;
    api<{ tasks: (Task | SentenceTask)[]; locked?: boolean; reason?: "nothing-due" | "no-words" }>(tasksUrl(topic))
      .then((r) => {
        if (cancelled) return;
        setTasks(r.tasks);
        setEmpty(r.locked ? "locked" : (r.reason ?? null));
        setIndex(0);
        setStats({ correct: 0, wrong: 0 });
      })
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [topic, reload]);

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

  const task = tasks[index];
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

  const graded = (correct: boolean) => setStats((s) => (correct ? { ...s, correct: s.correct + 1 } : { ...s, wrong: s.wrong + 1 }));
  const next = () => setIndex((i) => i + 1);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span>{topicLabel(topic)}</span>
        <span>
          {index + 1} / {tasks.length} · ✓ {stats.correct} · ✗ {stats.wrong}
        </span>
      </div>
      <GrammarTaskView key={`${index}-${task.id}`} task={task} onGraded={graded} onNext={next} onSkip={next} />
    </div>
  );
}

/** Formaufgabe oder Satzaufgabe (ALE-103) – für Trainer und Heute-Mix (ALE-104). */
export function GrammarTaskView({ task, ...props }: TaskViewProps<Task | SentenceTask>) {
  if (task.type !== "sentence") return <FormTaskView task={task} {...props} />;
  return (
    <Card>
      <CardContent className="py-4 sm:py-6">
        <SentenceTaskView task={task} {...props} />
      </CardContent>
    </Card>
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

