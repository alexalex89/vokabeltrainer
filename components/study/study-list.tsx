"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/error-message";
import { api } from "@/lib/client";
import { bookForms, shuffle, type CoverMode, type StudyLesson, type StudyVocab } from "@/lib/study";
import { LANGUAGE_LABELS, type Language } from "@/lib/types";

/**
 * Einprägen (ALE-96): die Vokabeln einer Lektion als Liste wie im Buch – links Fremdsprache, rechts Deutsch.
 * Eine Seite lässt sich abdecken, jede Zeile per Tipp auf- und wieder zudecken. Reine Übung, ändert keinen Lernstand.
 * Abgedeckter Text steht nicht im DOM, damit er sich auch nicht per Vorlesefunktion oder Markieren verrät.
 */
export function StudyList({ language, lessonId }: { language: Language; lessonId: string }) {
  const [data, setData] = useState<StudyLesson | null>(null);
  const [order, setOrder] = useState<StudyVocab[]>([]);
  const [shuffled, setShuffled] = useState(false);
  const [error, setError] = useState<Error | null>(null);
  const [cover, setCover] = useState<CoverMode>("none");
  const [revealed, setRevealed] = useState<Set<string>>(new Set());

  useEffect(() => {
    let cancelled = false;
    const qs = new URLSearchParams({ language, lessonId });
    api<StudyLesson>(`/api/study?${qs}`)
      .then((d) => {
        if (cancelled) return;
        setData(d);
        setOrder(d.vocabs);
      })
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, [language, lessonId]);

  if (error) {
    return (
      <ErrorMessage error={error}>
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href="/">Zur Startseite</Link>
        </Button>
      </ErrorMessage>
    );
  }
  if (!data) return <p className="text-muted-foreground">Lade …</p>;

  const foreign = LANGUAGE_LABELS[language];
  const views: { mode: CoverMode; label: string }[] = [
    { mode: "none", label: "Alles zeigen" },
    { mode: "foreign", label: `${foreign} abdecken` },
    { mode: "german", label: "Deutsch abdecken" },
  ];

  const changeCover = (mode: CoverMode) => {
    setCover(mode);
    setRevealed(new Set());
  };
  const toggle = (id: string) =>
    setRevealed((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  const reorder = (mix: boolean) => {
    setOrder(mix ? shuffle(data.vocabs) : data.vocabs);
    setShuffled(mix);
    setRevealed(new Set());
  };

  return (
    <div className="space-y-4" data-language={language}>
      <div className="space-y-1">
        <h1 className="flex items-center gap-2 text-xl font-semibold break-words">
          <span aria-hidden className="hidden size-2.5 shrink-0 rounded-full bg-(--lang) bunt:inline-block" />
          {data.lesson.textbookName} – {data.lesson.name}
        </h1>
        <p className="text-sm text-muted-foreground">
          Einprägen · {data.vocabs.length === 1 ? "1 Vokabel" : `${data.vocabs.length} Vokabeln`} · ändert deinen Lernstand nicht
        </p>
      </div>

      {data.vocabs.length === 0 ? (
        <p>Diese Lektion hat noch keine Vokabeln.</p>
      ) : (
        <>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Ansicht">
            {views.map((v) => (
              <Button
                key={v.mode}
                type="button"
                role="radio"
                aria-checked={cover === v.mode}
                variant={cover === v.mode ? "default" : "outline"}
                className="h-11 flex-1 md:h-9 sm:flex-none"
                onClick={() => changeCover(v.mode)}
              >
                {v.label}
              </Button>
            ))}
          </div>

          <div className="flex flex-wrap gap-2">
            {cover !== "none" && (
              <>
                <Button type="button" variant="secondary" className="h-11 md:h-9" onClick={() => setRevealed(new Set(order.map((v) => v.id)))}>
                  Alle aufdecken
                </Button>
                <Button type="button" variant="secondary" className="h-11 md:h-9" onClick={() => setRevealed(new Set())}>
                  Alle abdecken
                </Button>
              </>
            )}
            <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => reorder(true)}>
              Mischen
            </Button>
            {shuffled && (
              <Button type="button" variant="outline" className="h-11 md:h-9" onClick={() => reorder(false)}>
                Reihenfolge wie im Buch
              </Button>
            )}
          </div>

          <div className="grid grid-cols-2 gap-x-3 border-b pb-1 text-xs font-medium text-muted-foreground" aria-hidden>
            <span>{foreign}</span>
            <span>Deutsch</span>
          </div>
          <ul aria-label="Vokabeln" className="divide-y">
            {order.map((v) => (
              <li key={v.id}>
                <StudyRow vocab={v} cover={cover} revealed={revealed.has(v.id)} onToggle={() => toggle(v.id)} />
              </li>
            ))}
          </ul>
        </>
      )}

      <div className="flex flex-wrap gap-2">
        {data.vocabs.length > 0 && (
          <Button asChild className="h-11 md:h-9">
            <Link href={`/lernen?${new URLSearchParams({ language, mode: "test", lessonId })}`}>Lektion abfragen</Link>
          </Button>
        )}
        <Button asChild variant="outline" className="h-11 md:h-9">
          <Link href="/">Zur Startseite</Link>
        </Button>
      </div>
    </div>
  );
}

/** Platzhalter einer abgedeckten Seite; Kontrast text-foreground auf muted (muted-foreground reicht im Design Klassisch nicht). */
function Covered() {
  return (
    <span className="block rounded-md bg-muted px-2 py-1 text-center text-sm text-foreground">
      <span aria-hidden>antippen</span>
      <span className="sr-only">abgedeckt</span>
    </span>
  );
}

function StudyRow({ vocab: v, cover, revealed, onToggle }: { vocab: StudyVocab; cover: CoverMode; revealed: boolean; onToggle: () => void }) {
  const showForeign = cover !== "foreign" || revealed;
  const showGerman = cover !== "german" || revealed;
  // In einem <button> sind nur Inline-Elemente erlaubt, darum spans mit block/grid
  const cells = (
    <span className="grid grid-cols-2 gap-x-3 py-2 text-left">
      <span className="block min-w-0 break-words">
        {showForeign ? (
          <>
            <span className="block font-medium">
              {v.term}
              <span className="font-normal text-muted-foreground">{bookForms(v)}</span>
            </span>
            {v.example && <span className="block text-sm italic text-muted-foreground">{v.example}</span>}
          </>
        ) : (
          <Covered />
        )}
      </span>
      <span className="block min-w-0 break-words">{showGerman ? v.meanings.join(", ") : <Covered />}</span>
    </span>
  );
  if (cover === "none") return cells;
  return (
    <button type="button" aria-expanded={revealed} onClick={onToggle} className="block min-h-11 w-full rounded-md hover:bg-accent/50 focus-visible:outline-2 focus-visible:outline-ring">
      {cells}
    </button>
  );
}
