"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/client";
import { LANGUAGES, type Language } from "@/lib/types";
import { parseLanguages } from "@/lib/visibility";

/**
 * Fächer des angemeldeten Benutzers aus `/api/me` (ALE-97). `fixed` (z. B. alle Fächer in der Benutzerverwaltung)
 * überspringt den Aufruf. Bis zur Antwort ist `languages` null. Eine Antwort ohne gültige Liste gilt als "alle Fächer":
 * Die Tabs sind nur Bedienung, welche Lektionen sichtbar sind, entscheidet der Server.
 */
export function useLearnerLanguages(fixed?: readonly Language[]): { languages: Language[] | null; error: Error | null } {
  const [state, setState] = useState<{ languages: Language[] | null; error: Error | null }>({ languages: fixed ? [...fixed] : null, error: null });

  useEffect(() => {
    if (fixed) return;
    let cancelled = false;
    api<{ languages?: unknown }>("/api/me")
      .then((r) => !cancelled && setState({ languages: Array.isArray(r?.languages) ? parseLanguages(r.languages) : [...LANGUAGES], error: null }))
      .catch((e: Error) => !cancelled && setState({ languages: null, error: e }));
    return () => {
      cancelled = true;
    };
  }, [fixed]);

  return state;
}

export const NO_SUBJECTS_MESSAGE = "Für dich sind noch keine Fächer freigeschaltet. Sobald ein Admin deiner Klasse ein Fach zuordnet, erscheint es hier.";
