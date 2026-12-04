"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { ErrorMessage } from "@/components/error-message";
import { api } from "@/lib/client";
import type { LearnerText } from "@/lib/latin/texts";
import { TextReader } from "./text-reader";

const RATINGS = [
  { key: "gut", label: "Gut gelungen" },
  { key: "teilweise", label: "Teilweise" },
  { key: "nochmal", label: "Nochmal üben" },
] as const;
type Rating = (typeof RATINGS)[number]["key"];

/**
 * Übersetzen (ALE-105): freigegebene Lateintexte mit Fußnoten. Man übersetzt, deckt die Musterübersetzung auf (als
 * „Vorschlag“ gekennzeichnet) und bewertet sich selbst. Nichts wird gespeichert (Lernstand kommt später).
 * Der Vorschlag steht erst nach dem Aufdecken im DOM.
 */
export function TextTranslate() {
  const [texts, setTexts] = useState<LearnerText[] | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [current, setCurrent] = useState<LearnerText | null>(null);

  useEffect(() => {
    let cancelled = false;
    api<{ texts: LearnerText[] }>("/api/texts")
      .then((d) => !cancelled && setTexts(d.texts))
      .catch((e: Error) => !cancelled && setError(e));
    return () => {
      cancelled = true;
    };
  }, []);

  if (error) return <ErrorMessage error={error} />;
  if (!texts) return <p className="text-muted-foreground">Lade …</p>;
  if (current) return <Translate key={current.id} text={current} onBack={() => setCurrent(null)} />;
  if (!texts.length) return <p className="text-muted-foreground">Noch keine Texte zum Übersetzen.</p>;
  return (
    <ul className="space-y-2" aria-label="Texte zum Übersetzen">
      {texts.map((t) => (
        <li key={t.id}>
          <Button type="button" variant="outline" className="min-h-11 w-full justify-start text-left whitespace-normal" onClick={() => setCurrent(t)}>
            {t.title}
          </Button>
        </li>
      ))}
    </ul>
  );
}

function Translate({ text, onBack }: { text: LearnerText; onBack: () => void }) {
  const [answer, setAnswer] = useState("");
  const [revealed, setRevealed] = useState(false);
  const [rating, setRating] = useState<Rating | null>(null);

  return (
    <div className="space-y-4">
      <h2 className="text-lg font-semibold break-words">{text.title}</h2>
      <TextReader text={text} />
      <div className="space-y-1">
        <label htmlFor="translation" className="text-sm font-medium">
          Deine Übersetzung
        </label>
        <Textarea id="translation" value={answer} onChange={(e) => setAnswer(e.target.value)} rows={5} />
      </div>
      {!revealed ? (
        <Button type="button" className="min-h-11" onClick={() => setRevealed(true)}>
          Vorschlag aufdecken
        </Button>
      ) : (
        <section className="space-y-3 rounded-md border p-3" aria-label="Vorschlag">
          <h3 className="text-sm font-semibold">Vorschlag</h3>
          <p className="break-words whitespace-pre-line">{text.translation}</p>
          <p className="text-xs text-muted-foreground">Ein möglicher Vorschlag – andere Übersetzungen können genauso richtig sein.</p>
          <div className="space-y-2">
            <p className="text-sm font-medium">Wie ist es dir gelungen?</p>
            <div className="flex flex-wrap gap-2" role="group" aria-label="Selbstbewertung">
              {RATINGS.map((r) => (
                <Button key={r.key} type="button" variant={rating === r.key ? "default" : "outline"} aria-pressed={rating === r.key} className="min-h-11" onClick={() => setRating(r.key)}>
                  {r.label}
                </Button>
              ))}
            </div>
            {rating && <p className="text-sm text-muted-foreground">Deine Einschätzung zählt nur für dich und wird nicht gespeichert.</p>}
          </div>
        </section>
      )}
      <Button type="button" variant="outline" className="min-h-11" onClick={onBack}>
        Andere Texte
      </Button>
    </div>
  );
}
