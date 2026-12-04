"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api, jsonInit } from "@/lib/client";
import { describe, type FeatureKey } from "@/lib/latin/forms";
import type { SortOutcome, SortTask } from "@/lib/latin/tasks";
import { rowLabel, rowsFor } from "@/components/grammar/feature-grid";
import { SkipOnError, wrapChip, type TaskViewProps } from "@/components/grammar/task-common";
import { cn } from "@/lib/utils";

/** „Keine Form“: Ablage für Fallen. */
const NONE = "none";
type Place = FeatureKey | typeof NONE;

/**
 * Einordnen (ALE-104): Wort antippen, dann das Feld der Tabelle oder „keine Form“. Ein Feld nimmt beliebig viele Wörter
 * auf; ein belegtes Feld antippen hebt sein letztes Wort wieder auf. Die Zahl der Fallen nennt die Aufgabe nicht.
 * Handy: Tabelle als Raster ohne feste Breiten, alle Tippziele mindestens 44 px.
 */
export function SortTaskView({ task, onGraded, onNext, onSkip }: TaskViewProps<SortTask>) {
  const [places, setPlaces] = useState<(Place | null)[]>(() => task.items.map(() => null));
  const [selected, setSelected] = useState<number | null>(null);
  const [result, setResult] = useState<SortOutcome | null>(null);
  const [hint, setHint] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<Error | null>(null);
  const sending = useRef(false);
  const nextButton = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (result) nextButton.current?.focus();
  }, [result]);

  const grid = rowsFor(task.cells[0] ?? "1sg").filter(([sg, pl]) => task.cells.includes(sg) || task.cells.includes(pl));
  const hasSg = grid.some(([sg]) => task.cells.includes(sg));
  const at = (place: Place) => places.flatMap((p, i) => (p === place ? [i] : []));

  function tapPlace(place: Place) {
    if (result) return;
    setHint(false);
    if (selected !== null) {
      setPlaces((ps) => ps.map((p, i) => (i === selected ? place : p)));
      setSelected(null);
      return;
    }
    // nichts ausgewählt: das zuletzt abgelegte Wort wieder aufheben
    const here = at(place);
    if (here.length) {
      const last = here[here.length - 1];
      setPlaces((ps) => ps.map((p, i) => (i === last ? null : p)));
      setSelected(last);
    }
  }

  function tapTile(i: number) {
    if (result) return;
    setHint(false);
    setSelected((s) => (s === i ? null : i));
  }

  async function submit() {
    if (sending.current) return;
    if (places.some((p) => p === null)) {
      setHint(true);
      return;
    }
    sending.current = true;
    setSubmitting(true);
    setSubmitError(null);
    try {
      const items = task.items.map((item, i) => ({ vocabId: item.vocabId, form: item.form, cell: places[i] === NONE ? null : places[i] }));
      const r = await api<SortOutcome>("/api/grammar/sort/answer", jsonInit("POST", { skillKey: task.skillKey, items }));
      setResult(r);
      onGraded(r.correct);
    } catch (e) {
      setSubmitError(e as Error);
    } finally {
      sending.current = false;
      setSubmitting(false);
    }
  }

  const placeButton = (place: Place, label: string) => {
    const here = at(place);
    return (
      <button
        type="button"
        data-place={place}
        aria-label={here.length ? `${label}: ${here.map((i) => task.items[i].form).join(", ")}` : label}
        aria-disabled={result ? true : undefined}
        onClick={() => tapPlace(place)}
        className={cn(
          "flex min-h-11 w-full min-w-0 flex-wrap items-center gap-1 rounded-md border px-2 py-1 text-left text-base break-words",
          selected !== null && "border-primary border-dashed",
          result && "cursor-default",
        )}
      >
        {here.map((i) => (
          <span key={i} className={cn("rounded bg-muted px-1.5", result && (result.items[i]?.correct ? "text-success" : "text-destructive line-through"))}>
            {task.items[i].form}
          </span>
        ))}
      </button>
    );
  };

  const pool = task.items.map((_, i) => i).filter((i) => places[i] === null);

  return (
    <Card className={cn(result && (result.correct ? "border-success" : "border-destructive"))}>
      <CardContent className="space-y-4 py-4 sm:py-6">
        <p data-testid="grammar-prompt">
          Ordne die Wörter ein.
          <span className="block text-sm text-muted-foreground">Tippe ein Wort an, dann sein Feld. Nicht jedes Wort ist eine Form – solche gehören zu „keine Form“.</span>
        </p>

        {pool.length > 0 && (
          <div className="flex min-w-0 flex-wrap gap-2" role="group" aria-label="Wörter">
            {pool.map((i) => (
              <Button key={i} type="button" variant={selected === i ? "default" : "outline"} aria-pressed={selected === i} className={wrapChip} onClick={() => tapTile(i)}>
                {task.items[i].form}
              </Button>
            ))}
          </div>
        )}

        <div className={cn("grid items-center gap-1 text-sm", hasSg ? "grid-cols-[auto_minmax(0,1fr)_minmax(0,1fr)]" : "grid-cols-[auto_minmax(0,1fr)]")} data-testid="sort-grid">
          <span />
          {hasSg && <span className="text-muted-foreground">Sg.</span>}
          <span className="text-muted-foreground">Pl.</span>
          {grid.map(([sg, pl]) => (
            <div key={sg} className="contents">
              <span className="pr-1 text-muted-foreground">{rowLabel(sg)}</span>
              {hasSg && (task.cells.includes(sg) ? placeButton(sg, describe(sg)) : <span />)}
              {task.cells.includes(pl) ? placeButton(pl, describe(pl)) : <span />}
            </div>
          ))}
        </div>
        <div className="space-y-1 text-sm">
          <span className="text-muted-foreground">keine Form</span>
          {placeButton(NONE, "keine Form")}
        </div>

        {result && (
          <div className="space-y-2" role="status" data-testid="grammar-feedback">
            <p className={cn("text-lg font-semibold", result.correct ? "text-success" : "text-destructive")}>{result.correct ? "Richtig!" : "Leider falsch."}</p>
            <ul className="space-y-1 text-sm">
              {result.items.map((r, i) => (
                <li key={i} className="break-words">
                  <span aria-hidden>{r.correct ? "✓ " : "✗ "}</span>
                  <span className="font-semibold">{r.form}</span>: {r.expected.length ? r.expected.map(describe).join(" oder ") : "keine Form"}
                </li>
              ))}
            </ul>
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
            Ordne zuerst alle Wörter ein.
          </p>
        )}
        {submitError && <SkipOnError error={submitError} onSkip={onSkip} />}
      </CardContent>
    </Card>
  );
}
