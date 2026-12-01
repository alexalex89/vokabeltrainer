import { splitMeanings } from "@/lib/vocab-input";

/**
 * Einprägen (ALE-96): eine Lektion als Vokabelliste wie im Buch. Anders als die Abfrage-Karten
 * (lib/practice.ts) enthält sie die Lösungen – deshalb liefert /api/study nur sichtbare Lektionen.
 */
export interface StudyVocab {
  id: string;
  term: string;
  meanings: string[];
  wordType: string;
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
  example: string | null;
}

export interface StudyLesson {
  lesson: { id: string; name: string; textbookName: string };
  vocabs: StudyVocab[];
}

/** Welche Seite abgedeckt ist: keine, die Fremdsprache (mit Formen und Beispielsatz) oder Deutsch. */
export type CoverMode = "none" | "foreign" | "german";

type StudyRow = Omit<StudyVocab, "meanings"> & { meanings: unknown };

export function toStudyVocab(v: StudyRow): StudyVocab {
  return {
    id: v.id,
    term: v.term,
    meanings: splitMeanings(v.meanings),
    wordType: v.wordType,
    stemForms: v.stemForms,
    genitive: v.genitive,
    genus: v.genus,
    irregular: v.irregular,
    simplePast: v.simplePast,
    pastParticiple: v.pastParticiple,
    example: v.example,
  };
}

const filled = (s: string | null | undefined): s is string => !!s?.trim();

/**
 * Angaben hinter dem Begriff in Buchschreibweise: „, vocō, vocāvī, vocātum“, „, servī m.“, „ – went – gone“.
 * Gemeinsam für die Einprägen-Liste und die Lektionsverwaltung, damit beide gleich aussehen.
 */
export function bookForms(v: Pick<StudyVocab, "stemForms" | "genitive" | "genus" | "irregular" | "simplePast" | "pastParticiple">): string {
  let out = "";
  if (filled(v.stemForms)) out += `, ${v.stemForms.trim()}`;
  if (filled(v.genitive)) out += `, ${v.genitive.trim()}`;
  if (filled(v.genus)) out += ` ${v.genus.trim()}.`;
  if (v.irregular) {
    const forms = [v.simplePast, v.pastParticiple].filter(filled).map((f) => f.trim());
    if (forms.length) out += ` – ${forms.join(" – ")}`;
  }
  return out;
}

/** Fisher-Yates; gibt eine neue Liste zurück. `random` ist für Tests austauschbar. */
export function shuffle<T>(items: readonly T[], random: () => number = Math.random): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}
