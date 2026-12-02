export const LANGUAGES = ["latein", "englisch", "franzoesisch"] as const;
export type Language = (typeof LANGUAGES)[number];

export const WORD_TYPES = ["verb", "noun", "other"] as const;
export type WordType = (typeof WORD_TYPES)[number];

export const GENERA = ["m", "f", "n"] as const;
export type Genus = (typeof GENERA)[number];

/** Akzeptierte Schreibweisen fürs Genus – gemeinsam für Import (parseGenus) und Bewertung (gradeGenus). */
export const GENUS_WORDS: Record<Genus, string[]> = {
  m: ["m", "mask", "maskulin", "maskulinum", "masculinum", "männlich"],
  f: ["f", "fem", "feminin", "femininum", "weiblich"],
  n: ["n", "neutr", "neutrum", "sächlich"],
};

export const MODES = ["leitner", "test", "errors"] as const;
export type Mode = (typeof MODES)[number];

export const FIELD_NAMES = ["meaning", "term", "stemForms", "genitive", "genus", "simplePast", "pastParticiple"] as const;
export type FieldName = (typeof FIELD_NAMES)[number];

export const FIELD_LABELS: Record<FieldName, string> = {
  meaning: "Bedeutung (Deutsch)",
  term: "Englisch",
  stemForms: "Stammformen",
  genitive: "Genitiv",
  genus: "Genus",
  simplePast: "Simple Past",
  pastParticiple: "Past Participle",
};

export const LANGUAGE_LABELS: Record<Language, string> = {
  latein: "Latein",
  englisch: "Englisch",
  franzoesisch: "Französisch",
};

export const WORD_TYPE_LABELS: Record<WordType, string> = {
  verb: "Verb",
  noun: "Substantiv",
  other: "Sonstige",
};

export function isLanguage(v: unknown): v is Language {
  return typeof v === "string" && (LANGUAGES as readonly string[]).includes(v);
}

export function isMode(v: unknown): v is Mode {
  return typeof v === "string" && (MODES as readonly string[]).includes(v);
}

/** Editable vocab fields (drafts from import, admin edits, bulk save). */
export interface VocabDraft {
  term: string;
  meanings: string[];
  wordType: WordType;
  stemForms: string | null;
  genitive: string | null;
  genus: Genus | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
  example: string | null;
}

export const LEITNER_BOXES = 5;

/** Höchstzahl markierter Lektionen pro Sammel-Export (ALE-88, hält die URL kurz). */
export const MAX_BULK_LESSONS = 200;
