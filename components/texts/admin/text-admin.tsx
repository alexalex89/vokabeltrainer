"use client";

import { useCallback, useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/error-message";
import { TextReader } from "@/components/texts/translate/text-reader";
import { api, jsonInit } from "@/lib/client";
import { describe } from "@/lib/latin/forms";
import { TEXT_ROLE_LABELS, type TextCheck, type TextContent, type TextStatus } from "@/lib/latin/texts";

interface Textbook {
  id: string;
  name: string;
  language: string;
  lessons: { id: string; name: string }[];
}

interface Generated {
  textbookId: string;
  lessonIds: string[];
  content: TextContent;
  check: TextCheck;
  model: string;
  unrestricted: boolean;
}

interface AdminText {
  id: string;
  lessonIds: string[];
  status: TextStatus;
  content: TextContent | null;
  check: TextCheck;
  unrestricted: boolean;
}

const UNRESTRICTED_HINT = "Eine gewählte Lektion hat keine Fertigkeiten – die Grammatik ist deshalb nicht eingeschränkt.";

/**
 * Texte erzeugen und freigeben (ALE-105, nur Admin): Buch und Lektionen wählen, Text von der KI erzeugen lassen, Prüfung
 * ansehen, dann freigeben, als Entwurf speichern oder verwerfen. Freigeben geht nur ohne Prüffehler (prüft auch der Server).
 */
export function TextAdmin() {
  const [textbooks, setTextbooks] = useState<Textbook[] | null>(null);
  const [textbookId, setTextbookId] = useState("");
  const [lessonIds, setLessonIds] = useState<string[]>([]);
  const [preview, setPreview] = useState<Generated | null>(null);
  const [texts, setTexts] = useState<AdminText[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<Error | null>(null);

  useEffect(() => {
    api<Textbook[]>("/api/textbooks")
      .then((all) => {
        const latin = all.filter((t) => t.language === "latein");
        setTextbooks(latin);
        if (latin.length) setTextbookId(latin[0].id);
      })
      .catch(setError);
  }, []);

  const loadTexts = useCallback(() => {
    if (!textbookId) return;
    api<{ texts: AdminText[] }>(`/api/texts/manage?${new URLSearchParams({ textbookId })}`)
      .then((d) => setTexts(d.texts))
      .catch(setError);
  }, [textbookId]);
  useEffect(loadTexts, [loadTexts]);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(e as Error);
    } finally {
      setBusy(false);
    }
  };

  if (!textbooks) return error ? <ErrorMessage error={error} /> : <p className="text-muted-foreground">Lade …</p>;
  if (!textbooks.length) return <p className="text-muted-foreground">Es gibt noch kein Latein-Buch.</p>;
  const textbook = textbooks.find((t) => t.id === textbookId);

  const toggleLesson = (id: string) => setLessonIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  const generate = () => run(async () => setPreview(await api<Generated>("/api/texts/manage/generate", jsonInit("POST", { textbookId, lessonIds }))));
  const save = (status: TextStatus) =>
    run(async () => {
      if (!preview) return;
      const { content, ...rest } = preview;
      await api("/api/texts/manage", jsonInit("POST", { textbookId: rest.textbookId, lessonIds: rest.lessonIds, model: rest.model, ...content, status }));
      setPreview(null);
      loadTexts();
    });
  const setStatus = (id: string, status: TextStatus) =>
    run(async () => {
      await api(`/api/texts/manage/${id}`, jsonInit("PATCH", { status }));
      loadTexts();
    });
  const discard = (id: string) =>
    confirm("Diesen Text verwerfen?") &&
    run(async () => {
      await api(`/api/texts/manage/${id}`, { method: "DELETE" });
      loadTexts();
    });

  return (
    <section className="space-y-4 rounded-md border p-3" aria-label="Texte erzeugen (Admin)">
      <h2 className="text-lg font-semibold">Texte erzeugen</h2>
      {textbooks.length > 1 && (
        <label className="flex flex-col gap-1 text-sm">
          Buch
          <select
            className="min-h-11 rounded-md border bg-background px-2"
            value={textbookId}
            onChange={(e) => {
              setTextbookId(e.target.value);
              setLessonIds([]);
              setPreview(null);
            }}
          >
            {textbooks.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <fieldset className="space-y-1">
        <legend className="text-sm font-medium">Lektionen (Wörter und Grammatik)</legend>
        <div className="flex flex-wrap gap-2">
          {textbook?.lessons.map((l) => (
            <Button key={l.id} type="button" variant={lessonIds.includes(l.id) ? "default" : "outline"} aria-pressed={lessonIds.includes(l.id)} className="min-h-11 whitespace-normal" onClick={() => toggleLesson(l.id)}>
              {l.name}
            </Button>
          ))}
        </div>
      </fieldset>
      <Button type="button" className="min-h-11" disabled={busy || !lessonIds.length} onClick={generate}>
        {busy ? "Bitte warten …" : "Text erzeugen"}
      </Button>
      {error && <ErrorMessage error={error} />}

      {preview && (
        <div className="space-y-3 rounded-md border p-3" aria-label="Vorschau">
          <TextDetails content={preview.content} check={preview.check} unrestricted={preview.unrestricted} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" className="min-h-11" disabled={busy || !preview.check.ok} onClick={() => save("released")}>
              Freigeben
            </Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => save("draft")}>
              Als Entwurf speichern
            </Button>
            <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setPreview(null)}>
              Verwerfen
            </Button>
          </div>
        </div>
      )}

      {texts.length > 0 && (
        <div className="space-y-3">
          <h3 className="font-semibold">Gespeicherte Texte</h3>
          {texts.map((t) => (
            <article key={t.id} className="space-y-2 rounded-md border p-3">
              <p className="text-sm text-muted-foreground">{t.status === "released" ? (t.check.ok ? "Freigegeben" : "Freigegeben, aber für Lernende ausgeblendet (Prüffehler)") : "Entwurf"}</p>
              {t.content ? <TextDetails content={t.content} check={t.check} unrestricted={t.unrestricted} /> : <Issues check={t.check} />}
              <div className="flex flex-wrap gap-2">
                {t.status === "draft" ? (
                  <Button type="button" className="min-h-11" disabled={busy || !t.check.ok} onClick={() => setStatus(t.id, "released")}>
                    Freigeben
                  </Button>
                ) : (
                  <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => setStatus(t.id, "draft")}>
                    Zurück zum Entwurf
                  </Button>
                )}
                <Button type="button" variant="outline" className="min-h-11" disabled={busy} onClick={() => discard(t.id)}>
                  Verwerfen
                </Button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

function Issues({ check }: { check: TextCheck }) {
  if (check.ok) {
    return (
      <p className="text-sm text-muted-foreground">
        Automatische Prüfung bestanden: Formen, Kasus der Satzglieder und Kongruenz stimmen mit der Analyse der KI überein. Ob die Analyse zum Satz passt, bitte vor dem Freigeben selbst gegenlesen.
      </p>
    );
  }
  return (
    <div role="alert" className="space-y-1">
      <p className="text-sm font-medium text-destructive">Prüffehler – so lässt sich der Text nicht freigeben:</p>
      <ul className="list-disc space-y-1 pl-5 text-sm text-destructive">
        {check.issues.map((i, n) => (
          <li key={n} className="break-words">
            Satz {i.sentence + 1}: {i.message}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** Text mit Fußnoten, Prüfergebnis, Bestimmungen je Wort (aufklappbar) und Vorschlag. */
function TextDetails({ content, check, unrestricted }: { content: TextContent; check: TextCheck; unrestricted: boolean }) {
  const flagged = new Set(check.issues.filter((i) => i.word !== null).map((i) => `${i.sentence}:${i.word}`));
  const reader = {
    sentences: content.sentences.map((s, si) => s.words.map((w, wi) => ({ form: w.form, punct: w.punct, footnote: check.footnoteOf[si]?.[wi] ?? null }))),
    footnotes: check.footnotes,
  };
  return (
    <div className="space-y-3">
      <h4 className="font-semibold break-words">{content.title}</h4>
      <TextReader text={reader} />
      {unrestricted && <p className="text-sm text-muted-foreground">{UNRESTRICTED_HINT}</p>}
      <Issues check={check} />
      <details className="text-sm">
        <summary className="flex min-h-11 cursor-pointer items-center">Bestimmungen je Wort</summary>
        <ol className="space-y-2">
          {content.sentences.map((s, si) => (
            <li key={si} className="break-words">
              {s.words.map((w, wi) => (
                <span key={wi} className={flagged.has(`${si}:${wi}`) ? "text-destructive underline" : undefined}>
                  {wi > 0 && " · "}
                  <span lang="la">{w.form}</span> ({w.key ? `${describe(w.key)}, ` : ""}
                  {TEXT_ROLE_LABELS[w.role]})
                </span>
              ))}
            </li>
          ))}
        </ol>
      </details>
      <div className="text-sm">
        <p className="font-medium">Vorschlag</p>
        <p className="break-words whitespace-pre-line">{content.translation}</p>
      </div>
    </div>
  );
}
