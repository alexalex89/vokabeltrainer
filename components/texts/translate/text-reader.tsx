"use client";

import { Fragment } from "react";
import type { LearnerText } from "@/lib/latin/texts";

/** Lateintext mit hochgestellten Fußnotennummern und den Fußnoten (Lernform und Bedeutung) darunter (ALE-105). */
export function TextReader({ text }: { text: Pick<LearnerText, "sentences" | "footnotes"> }) {
  return (
    <div className="space-y-3">
      <p lang="la" className="text-lg leading-relaxed break-words">
        {text.sentences.map((sentence, si) => (
          <Fragment key={si}>
            {si > 0 && " "}
            {sentence.map((w, wi) => (
              <Fragment key={wi}>
                {wi > 0 && " "}
                {w.form}
                {w.footnote !== null && <sup className="text-xs text-muted-foreground">{w.footnote}</sup>}
                {w.punct}
              </Fragment>
            ))}
          </Fragment>
        ))}
      </p>
      {text.footnotes.length > 0 && (
        <ol className="space-y-1 border-t pt-2 text-sm text-muted-foreground" aria-label="Fußnoten">
          {text.footnotes.map((f) => (
            <li key={f.n} className="break-words">
              <sup>{f.n}</sup> <span lang="la">{f.learningForm}</span>: {f.meanings.join(", ")}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
