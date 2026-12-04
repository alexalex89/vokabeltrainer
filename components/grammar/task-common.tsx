"use client";

import { Button } from "@/components/ui/button";
import { ErrorMessage } from "@/components/error-message";

/** Gemeinsames der Aufgaben-Ansichten (ALE-104). */

/** Knöpfe nehmen beim Antippen keinen Fokus: das Textfeld behält ihn, die Bildschirmtastatur bleibt offen. */
export const keepFocus = (e: React.MouseEvent) => e.preventDefault();

export interface TaskViewProps<T> {
  task: T;
  /** Nach jeder bewerteten Antwort (bei der Formenkette nach jedem Schritt). */
  onGraded: (correct: boolean) => void;
  onNext: () => void;
  /** Weiter ohne Antwort, z. B. wenn das Wort nicht mehr geübt wird. */
  onSkip: () => void;
}

/** Chips, die lange Wörter umbrechen statt über den Rand zu laufen (Button ist sonst nowrap). */
export const wrapChip = "h-auto min-h-11 whitespace-normal break-words text-base";

/** Fehler beim Prüfen mit „Aufgabe überspringen“ (z. B. Wort nicht mehr übbar, Freigabe geändert). */
export function SkipOnError({ error, onSkip }: { error: Error; onSkip: () => void }) {
  return (
    <ErrorMessage error={error}>
      <Button type="button" variant="outline" className="h-11 md:h-9" onClick={onSkip}>
        Aufgabe überspringen
      </Button>
    </ErrorMessage>
  );
}

