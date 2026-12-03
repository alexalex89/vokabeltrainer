import { normalize, stripMacrons } from "@/lib/grading";

/**
 * Latein-Formengenerator (ALE-99): Präsens Aktiv und Nom./Akk./Dat. der a-, o- und kons. Deklination.
 * Formen werden ohne Längenzeichen und kleingeschrieben erzeugt; Längenzeichen dienen nur der Klassifikation.
 */

export const VERB_PARADIGMS = ["conj-a", "conj-e", "conj-i", "conj-kons", "conj-kons-i", "esse", "posse"] as const;
export const NOUN_PARADIGMS = ["decl-a", "decl-o", "decl-kons"] as const;
export type VerbParadigm = (typeof VERB_PARADIGMS)[number];
export type NounParadigm = (typeof NOUN_PARADIGMS)[number];
export type Paradigm = VerbParadigm | NounParadigm;

export const FLAGS = ["neuter", "pluralOnly"] as const;
export type Flag = (typeof FLAGS)[number];

/** Merkmale als stabile Schlüssel (auch in GrammarAttempt.features gespeichert): Person/Numerus bzw. Kasus/Numerus. */
export const VERB_KEYS = ["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"] as const;
export const NOUN_KEYS = ["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"] as const;
export type VerbKey = (typeof VERB_KEYS)[number];
export type NounKey = (typeof NOUN_KEYS)[number];
export type FeatureKey = VerbKey | NounKey;

/** Alle Merkmale; was ein Lernender davon sieht, bestimmt die Freischaltung (lib/latin/skills.ts, ALE-100). */
export const ALL_FEATURES: ReadonlySet<FeatureKey> = new Set<FeatureKey>([...VERB_KEYS, ...NOUN_KEYS]);

export interface Lexeme {
  vocabId: string;
  paradigm: Paradigm;
  /** Stamm ohne Längenzeichen; bei esse-Komposita das Präfix (adesse → "ad"), bei esse/posse leer. */
  stem: string;
  flags: readonly Flag[];
  /** Kopfwort ohne Längenzeichen, kleingeschrieben (Nom. Sg. bzw. Nom. Pl. bei Pluralwörtern, Infinitiv bei Verben). */
  lemma: string;
}

export interface GeneratedForm {
  key: FeatureKey;
  form: string;
}

export function isVerbParadigm(p: string): p is VerbParadigm {
  return (VERB_PARADIGMS as readonly string[]).includes(p);
}

export function isNounParadigm(p: string): p is NounParadigm {
  return (NOUN_PARADIGMS as readonly string[]).includes(p);
}

export function isVerbKey(k: unknown): k is VerbKey {
  return typeof k === "string" && (VERB_KEYS as readonly string[]).includes(k);
}

export function isNounKey(k: unknown): k is NounKey {
  return typeof k === "string" && (NOUN_KEYS as readonly string[]).includes(k);
}

/** Eingabe bzw. Form vergleichbar machen: klein, ohne Rand-Leerzeichen und ohne Längenzeichen. */
export function plain(s: string): string {
  return stripMacrons(normalize(s));
}

const VERB_ENDINGS: Record<Exclude<VerbParadigm, "esse" | "posse">, readonly string[]> = {
  "conj-a": ["o", "as", "at", "amus", "atis", "ant"],
  "conj-e": ["eo", "es", "et", "emus", "etis", "ent"],
  "conj-i": ["io", "is", "it", "imus", "itis", "iunt"],
  "conj-kons": ["o", "is", "it", "imus", "itis", "unt"],
  "conj-kons-i": ["io", "is", "it", "imus", "itis", "iunt"],
};
const ESSE = ["sum", "es", "est", "sumus", "estis", "sunt"];
const POSSE = ["possum", "potes", "potest", "possumus", "potestis", "possunt"];

function verbForms(lex: Lexeme): string[] {
  switch (lex.paradigm) {
    case "esse":
      return ESSE.map((f) => lex.stem + f);
    case "posse":
      return POSSE;
    default:
      return VERB_ENDINGS[lex.paradigm as keyof typeof VERB_ENDINGS].map((e) => lex.stem + e);
  }
}

/** Reihenfolge wie NOUN_KEYS: Nom./Akk./Dat. Sg., dann Pl. */
function nounForms(lex: Lexeme): string[] {
  const { stem, lemma } = lex;
  const neuter = lex.flags.includes("neuter");
  switch (lex.paradigm) {
    case "decl-a":
      return [stem + "a", stem + "am", stem + "ae", stem + "ae", stem + "as", stem + "is"];
    case "decl-o":
      return neuter
        ? [stem + "um", stem + "um", stem + "o", stem + "a", stem + "a", stem + "is"]
        : [lemma, stem + "um", stem + "o", stem + "i", stem + "os", stem + "is"];
    default:
      return neuter
        ? [lemma, lemma, stem + "i", stem + "a", stem + "a", stem + "ibus"]
        : [lemma, stem + "em", stem + "i", stem + "es", stem + "es", stem + "ibus"];
  }
}

/** Alle Formen eines Wortes; Pluralwörter nur im Plural. */
export function generate(lex: Lexeme): GeneratedForm[] {
  if (isVerbParadigm(lex.paradigm)) {
    const forms = verbForms(lex);
    return VERB_KEYS.map((key, i) => ({ key, form: forms[i] }));
  }
  const forms = nounForms(lex);
  const all = NOUN_KEYS.map((key, i) => ({ key, form: forms[i] }));
  return lex.flags.includes("pluralOnly") ? all.filter((f) => f.key.endsWith(".pl")) : all;
}

export function formOf(lex: Lexeme, key: FeatureKey): string | null {
  return generate(lex).find((f) => f.key === key)?.form ?? null;
}

export interface Analysis {
  vocabId: string;
  paradigm: Paradigm;
  key: FeatureKey;
}

/**
 * Alle Bestimmungen einer Form unter den übergebenen Wörtern, gefiltert auf den Lernstand (`unlocked`).
 * Abweichend von der Skizze `analyze(form, unlockedFeatures)` im Issue braucht die Funktion die Kandidaten,
 * weil es keinen Wortbestand im Code gibt: z. B. dominīs → Dat. Pl. des a- und des o-Wortes.
 */
export function analyze(form: string, lexemes: readonly Lexeme[], unlocked: ReadonlySet<FeatureKey> = ALL_FEATURES): Analysis[] {
  const given = plain(form);
  if (!given) return [];
  const out: Analysis[] = [];
  for (const lex of lexemes) {
    for (const f of generate(lex)) {
      if (f.form === given && unlocked.has(f.key)) out.push({ vocabId: lex.vocabId, paradigm: lex.paradigm, key: f.key });
    }
  }
  return out;
}

const PERSON_LABELS: Record<string, string> = { "1": "1. Pers.", "2": "2. Pers.", "3": "3. Pers." };
const CASE_LABELS: Record<string, string> = { nom: "Nom.", akk: "Akk.", dat: "Dat." };
const NUMBER_LABELS: Record<string, string> = { sg: "Sg.", pl: "Pl." };

/** "1sg" → "1. Pers. Sg.", "dat.pl" → "Dat. Pl." */
export function describe(key: FeatureKey): string {
  if (isVerbKey(key)) return `${PERSON_LABELS[key[0]]} ${NUMBER_LABELS[key.slice(1)]}`;
  const [c, n] = key.split(".");
  return `${CASE_LABELS[c]} ${NUMBER_LABELS[n]}`;
}

export const PARADIGM_LABELS: Record<Paradigm, string> = {
  "conj-a": "a-Konjugation",
  "conj-e": "e-Konjugation",
  "conj-i": "i-Konjugation",
  "conj-kons": "konsonantische Konjugation",
  "conj-kons-i": "konsonantische Konjugation mit i-Erweiterung",
  esse: "esse (unregelmäßig)",
  posse: "posse (unregelmäßig)",
  "decl-a": "a-Deklination",
  "decl-o": "o-Deklination",
  "decl-kons": "konsonantische Deklination",
};

export interface TableRow {
  key: FeatureKey;
  label: string;
  form: string;
}

/** Formentabelle für die Erklärung nach einem Fehler, nur mit freigeschalteten Merkmalen. */
export function formTable(lex: Lexeme, unlocked: ReadonlySet<FeatureKey> = ALL_FEATURES): TableRow[] {
  return generate(lex)
    .filter((f) => unlocked.has(f.key))
    .map((f) => ({ key: f.key, label: describe(f.key), form: f.form }));
}
