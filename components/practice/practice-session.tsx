"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { ErrorMessage } from "@/components/error-message";
import { useDesign } from "@/components/design/design-provider";
import { useReducedMotion } from "@/components/design/use-reduced-motion";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { api, jsonInit } from "@/lib/client";
import { completionPraise, pickPraise } from "@/lib/design";
import { playSuccessSound, unlockSound } from "@/lib/sound";
import { keyboardInset, onKeyboardGrow, revealAboveKeyboard } from "@/lib/keyboard";
import type { PracticeCard } from "@/lib/practice";
import type { Task } from "@/lib/latin/tasks";
import type { SentenceTask } from "@/lib/latin/sentences";
import { mixToday, type TodayItem } from "@/lib/today";
import { GrammarTaskView } from "@/components/grammar/grammar-trainer";
import type { FieldResult } from "@/lib/grading";
import { FIELD_LABELS, GENERA, LANGUAGE_LABELS, WORD_TYPE_LABELS, type FieldName, type Language, type Mode, type WordType } from "@/lib/types";
import { cn } from "@/lib/utils";

interface AnswerResult {
  correct: boolean;
  box: number;
  fields: FieldResult[];
  solution: { example: string | null };
}

const MODE_TITLES: Record<Mode, string> = { leitner: "Abfragen (Karteikasten)", test: "Testmodus", errors: "Fehlerliste" };
export const TODAY_TITLE = "Heute";
export const GRAMMAR_LOAD_FAILED = "Die Grammatik konnte gerade nicht geladen werden – heute nur Vokabeln.";

type GrammarItem = Task | SentenceTask;
type Item = TodayItem<PracticeCard, GrammarItem>;

/** Knöpfe nehmen beim Antippen keinen Fokus: das Textfeld behält ihn, die Bildschirmtastatur bleibt offen. */
const keepFocus = (e: React.MouseEvent) => e.preventDefault();

/**
 * Abfragen, Testmodus und Fehlerliste. `today` (Heute-Mix, ALE-104): fällige Karten; bei Latein zusätzlich die Runde
 * „Fällige Grammatik“ dazwischen gemischt. Ohne freigeschaltete oder fällige Grammatik (und in anderen Fächern) bleibt
 * es ein reiner Vokabelmix. Ein Fehler beim Laden der Grammatik blockiert die Vokabeln nicht.
 */
export function PracticeSession({ language, mode, lessonId, today = false }: { language: Language; mode: Mode; lessonId?: string; today?: boolean }) {
  const withGrammar = today && language === "latein";
  const [items, setItems] = useState<Item[] | null>(null);
  const [grammarError, setGrammarError] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const [genusHint, setGenusHint] = useState(false);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<Partial<Record<FieldName, string>>>({});
  const [result, setResult] = useState<AnswerResult | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [stats, setStats] = useState({ correct: 0, wrong: 0 });
  const [reload, setReload] = useState(0);
  // Zuspruch im Design „Bunt“: einmal beim Prüfen gewählt, damit er beim Neurendern nicht wechselt
  const [praise, setPraise] = useState<string | null>(null);
  const { design, sound } = useDesign();
  const reducedMotion = useReducedMotion();
  const bunt = design === "bunt";
  const animate = bunt && !reducedMotion;
  const firstInput = useRef<HTMLInputElement>(null);
  const nextButton = useRef<HTMLButtonElement>(null);
  const resultBlock = useRef<HTMLDivElement>(null);
  const keyboardSpacer = useRef<HTMLDivElement>(null);
  const inputs = useRef<Partial<Record<FieldName, HTMLInputElement | null>>>({});

  useEffect(() => {
    const qs = new URLSearchParams({ language, mode, ...(lessonId ? { lessonId } : {}) });
    const grammar: Promise<GrammarItem[] | null> = withGrammar
      ? api<{ tasks: GrammarItem[] }>("/api/grammar/due").then(
          (r) => r.tasks,
          () => null,
        )
      : Promise.resolve([]);
    Promise.all([api<{ cards: PracticeCard[] }>(`/api/practice?${qs}`), grammar])
      .then(([r, tasks]) => {
        setItems(mixToday(r.cards, tasks ?? []));
        setGrammarError(tasks === null);
        setIndex(0);
        setStats({ correct: 0, wrong: 0 });
      })
      .catch((e: Error) => setError(e));
  }, [language, mode, lessonId, withGrammar, reload]);

  // Nach dem Prüfen bleibt der Fokus im Textfeld (Tastatur bleibt offen, Enter = Weiter). Bei einer neuen Karte
  // wandert er ins erste Feld. Nur Karten ganz ohne Textfeld geben Weiter den Fokus.
  useEffect(() => {
    if (!result) {
      firstInput.current?.focus();
      return;
    }
    // Fokus liegt meist noch im Textfeld; sonst (z. B. Klick auf Prüfen ohne Fokus im Feld) bekommt Weiter ihn, damit Enter weiterführt
    const inCard = Object.values(inputs.current).some((el) => el && el === document.activeElement);
    if (!inCard) nextButton.current?.focus();
    // Ergebnis und Weiter über die (offene) Tastatur holen; der Abstandhalter schafft unten Platz zum Scrollen
    // und folgt der Tastaturhöhe, solange das Ergebnis steht (Tastatur zu → kein leerer Bereich)
    const fitSpacer = () => {
      if (keyboardSpacer.current) keyboardSpacer.current.style.height = `${keyboardInset()}px`;
    };
    const reveal = () => {
      fitSpacer();
      if (resultBlock.current) revealAboveKeyboard(resultBlock.current);
    };
    reveal();
    const vv = window.visualViewport;
    vv?.addEventListener("resize", fitSpacer);
    const stopReveal = onKeyboardGrow(reveal);
    return () => {
      vv?.removeEventListener("resize", fitSpacer);
      stopReveal();
    };
  }, [result, index, items]);

  if (error) return <ErrorMessage error={error} />;
  if (!items) return <p className="text-muted-foreground">Lade …</p>;

  const title = today ? TODAY_TITLE : MODE_TITLES[mode];
  const graded = (correct: boolean) => setStats((s) => (correct ? { ...s, correct: s.correct + 1 } : { ...s, wrong: s.wrong + 1 }));
  // Kettenschritte zählen einzeln, deshalb im Heute-Mix die Zahl der Antworten statt der Aufgaben
  const total = withGrammar ? stats.correct + stats.wrong : items.length;
  const grammarNotice = grammarError && (
    <p className="text-sm text-muted-foreground" role="status" data-testid="grammar-load-failed">
      {GRAMMAR_LOAD_FAILED}
    </p>
  );

  const item = items[index];
  if (!item) {
    return (
      <Card>
        <CardContent className="space-y-4 py-6">
          {grammarNotice}
          {items.length === 0 ? (
            <p>{mode === "errors" ? "Die Fehlerliste ist leer – super!" : "Gerade ist nichts fällig. Komm später wieder!"}</p>
          ) : bunt ? (
            <Completion correct={stats.correct} total={total} animate={animate} />
          ) : (
            <p className="text-lg">
              Fertig! {stats.correct} von {total} richtig.
            </p>
          )}
          <div className="flex gap-2 bunt:justify-center">
            {items.length > 0 && <Button onClick={() => { setItems(null); setReload((r) => r + 1); }}>Nochmal</Button>}
            <Button asChild variant="outline">
              <Link href="/">Zur Übersicht</Link>
            </Button>
          </div>
        </CardContent>
      </Card>
    );
  }

  const header = (
    <>
      <div className="flex items-center justify-between text-sm text-muted-foreground">
        <span className="flex items-center gap-2">
          {/* Bunt: Punkt in der Sprachfarbe, damit man sieht, was man übt */}
          <span aria-hidden className="hidden size-2.5 rounded-full bg-(--lang) bunt:inline-block" />
          {title}
        </span>
        <span>
          {index + 1} / {items.length} · ✓ {stats.correct} · ✗ {stats.wrong}
        </span>
      </div>
      <div aria-hidden className="hidden h-2 overflow-hidden rounded-full bg-border bunt:block">
        <div className="h-full rounded-full bg-(--lang) transition-[width]" style={{ width: `${((index + (result ? 1 : 0)) / items.length) * 100}%` }} />
      </div>
    </>
  );

  // Heute-Mix: Grammatikaufgabe zwischen den Karten
  if (item.kind === "grammar") {
    const task = item.task;
    return (
      <div data-language={language}>
        <div className="space-y-4">
          {header}
          {grammarNotice}
          <GrammarTaskView key={`${index}-${task.id}`} task={task} onGraded={graded} onNext={() => setIndex((i) => i + 1)} onSkip={() => setIndex((i) => i + 1)} />
        </div>
      </div>
    );
  }

  const card = item.card;
  const genusPending = card.fields.includes("genus") && !answers.genus;

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (result) return next();
    if (submitting) return;
    // Ohne Genus nicht prüfen (gleich für Enter und den Prüfen-Knopf), sonst wäre die Antwort nur aus Versehen falsch
    if (genusPending) {
      setGenusHint(true);
      return;
    }
    setSubmitting(true);
    setGenusHint(false);
    // iOS gibt Audio nur innerhalb der Nutzergeste frei, also vor dem Abruf (der Ton folgt nach dem Ergebnis)
    const withSound = bunt && sound;
    if (withSound) unlockSound();
    try {
      const r = await api<AnswerResult>("/api/practice/answer", jsonInit("POST", { vocabId: card.id, mode, answers }));
      setSubmitError(null);
      setResult(r);
      setPraise(bunt && r.correct ? pickPraise() : null);
      if (withSound && r.correct) playSuccessSound();
      graded(r.correct);
    } catch (err) {
      // Karte und Eingaben bleiben stehen, Prüfen kann erneut gedrückt werden
      setSubmitError(err as Error);
    } finally {
      setSubmitting(false);
    }
  }

  function next() {
    setResult(null);
    setPraise(null);
    setAnswers({});
    setSubmitError(null);
    setGenusHint(false);
    setIndex((i) => i + 1);
  }

  const fieldResult = (name: FieldName) => result?.fields.find((f) => f.name === name);
  const textFields: FieldName[] = card.fields.filter((n) => n !== "genus");
  const nextTextField = (name: FieldName) => textFields[textFields.indexOf(name) + 1];
  // Vor dem Prüfen springt Enter ins nächste Textfeld ("next"), sonst prüft es bzw. geht weiter ("go").
  // "next" nur dort, wo es ein nächstes Textfeld gibt: Chrome auf Android schickt bei "next" kein Enter,
  // sondern springt selbst ins nächste Feld – nach dem Prüfen oder vor der Genus-Auswahl täte die Taste sonst nichts.
  const enterKeyHint = (name: FieldName) => (!result && nextTextField(name) ? "next" : "go");

  function onEnter(e: React.KeyboardEvent<HTMLInputElement>, name: FieldName) {
    if (e.key !== "Enter" || e.nativeEvent.isComposing || result) return;
    const following = nextTextField(name);
    if (following) {
      e.preventDefault();
      inputs.current[following]?.focus();
    }
  }

  return (
    <div data-language={language}>
      <div className="space-y-4">
        {header}
        {grammarNotice}

        <Card className={cn("bunt:border-2", bunt && result?.correct && "border-success", animate && result?.correct && "animate-glow")}>
          <CardContent className="space-y-4 py-4 sm:space-y-5 sm:py-6">
            <div className="bunt:border-l-4 bunt:border-(--lang) bunt:pl-3">
              <div className="text-xs text-muted-foreground">
                {card.lessonName}
                {card.wordType !== "other" && ` · ${WORD_TYPE_LABELS[card.wordType as WordType] ?? ""}`}
              </div>
              <div className="mt-1 text-2xl font-semibold break-words bunt:text-3xl" data-testid="prompt">
                {card.prompt}
              </div>
            </div>

            <form onSubmit={submit} className="space-y-3 sm:space-y-4">
              {card.fields.map((name, i) => {
                const fr = fieldResult(name);
                return (
                  <div key={name} className="space-y-1.5">
                    <Label htmlFor={`f-${name}`}>{name === "term" ? LANGUAGE_LABELS[language] : FIELD_LABELS[name]}</Label>
                    {name === "genus" ? (
                      <div className="flex gap-2" role="radiogroup" aria-label="Genus">
                        {/* Französisch kennt kein Neutrum (ALE-97) */}
                        {GENERA.filter((g) => language !== "franzoesisch" || g !== "n").map((g) => (
                          <Button
                            key={g}
                            type="button"
                            role="radio"
                            aria-checked={answers.genus === g}
                            variant={answers.genus === g ? "default" : "outline"}
                            className="h-11 min-w-11 flex-1 text-base sm:flex-none"
                            disabled={!!result}
                            onMouseDown={keepFocus}
                            onClick={() => {
                              setAnswers((a) => ({ ...a, genus: g }));
                              setGenusHint(false);
                            }}
                          >
                            {g}
                          </Button>
                        ))}
                      </div>
                    ) : (
                      <Input
                        id={`f-${name}`}
                        ref={(el) => {
                          inputs.current[name] = el;
                          if (i === 0) firstInput.current = el;
                        }}
                        value={answers[name] ?? ""}
                        // nicht readOnly: iOS schließt sonst die Tastatur; nach dem Prüfen werden Eingaben ignoriert
                        onChange={(e) => {
                          if (result) return;
                          // Wert sofort lesen: der Updater läuft erst beim Rendern, dann kann React das Feld schon zurückgesetzt haben
                          const value = e.target.value;
                          setAnswers((a) => ({ ...a, [name]: value }));
                        }}
                        onKeyDown={(e) => onEnter(e, name)}
                        aria-readonly={result ? true : undefined}
                        enterKeyHint={enterKeyHint(name)}
                        autoComplete="off"
                        autoCapitalize="off"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder={name === "stemForms" ? "Formen mit Komma trennen" : undefined}
                        className={cn(
                          "h-11",
                          result && "bg-muted caret-transparent",
                          fr && (fr.correct ? "border-success" : "border-destructive"),
                          // Bunt: falsche Eingabe wackelt kurz, ohne zu bestrafen
                          animate && fr && !fr.correct && "animate-shake",
                        )}
                      />
                    )}
                    {name === "genus" && genusHint && (
                      <p className="text-sm text-destructive" role="status">
                        Bitte Genus wählen
                      </p>
                    )}
                    {fr && <FieldFeedback result={fr} />}
                  </div>
                );
              })}

              {result ? (
                <div className="space-y-3" ref={resultBlock}>
                  {result.correct && praise ? (
                    <p className="flex items-center gap-2 text-xl font-semibold text-success" data-testid="praise">
                      <span data-testid="praise-check" aria-hidden className={cn("inline-flex size-8 items-center justify-center rounded-full bg-success text-white", animate && "animate-pop")}>
                        <Check className="size-5" strokeWidth={3} />
                      </span>
                      {praise}
                      {mode === "leitner" && <span className="text-sm font-normal text-muted-foreground">→ Fach {result.box}</span>}
                    </p>
                  ) : (
                    <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>
                      {result.correct ? "Richtig!" : "Leider falsch."}
                      {mode === "leitner" && <span className="ml-2 text-sm font-normal text-muted-foreground">→ Fach {result.box}</span>}
                    </p>
                  )}
                  {result.solution.example && <p className="text-sm italic text-muted-foreground">{result.solution.example}</p>}
                  <Button ref={nextButton} type="submit" className="h-11 w-full" onMouseDown={keepFocus}>
                    Weiter
                  </Button>
                </div>
              ) : (
                <Button type="submit" className="h-11 w-full" disabled={submitting} onMouseDown={keepFocus}>
                  Prüfen
                </Button>
              )}
              {submitError && <ErrorMessage error={submitError} />}
            </form>
          </CardContent>
        </Card>
      </div>
      {/* Platz unter der Karte in Höhe der Tastatur, damit Ergebnis und Weiter darüber gescrollt werden können (iOS) */}
      {result && <div ref={keyboardSpacer} aria-hidden data-testid="keyboard-spacer" />}
    </div>
  );
}

/** Abschluss-Ansicht im Design „Bunt“: Lob und Kennzahlen (ALE-89). */
function Completion({ correct, total, animate }: { correct: number; total: number; animate: boolean }) {
  const share = total > 0 ? Math.round((correct / total) * 100) : 0;
  return (
    <div className="space-y-3 text-center">
      <p className={cn("text-2xl font-semibold text-primary", animate && "animate-pop")}>{completionPraise(correct, total)}</p>
      <p className="text-lg" data-testid="completion-score">
        <span className="text-3xl font-semibold">{correct}</span> von {total} richtig
      </p>
      <div aria-hidden className="h-3 overflow-hidden rounded-full bg-muted">
        <div className="h-full rounded-full bg-success" style={{ width: `${share}%` }} />
      </div>
      <p className="text-sm text-muted-foreground">{share} % richtig</p>
    </div>
  );
}

function FieldFeedback({ result }: { result: FieldResult }) {
  if (result.correct && !result.typo) return <p className="text-sm text-success">✓</p>;
  if (result.correct) return <p className="text-sm text-success">Fast richtig – richtig geschrieben: {result.expected}</p>;
  return <p className="text-sm text-destructive">Richtig wäre: {result.expected}</p>;
}
