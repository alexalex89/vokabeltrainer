import { GENUS_WORDS, type FieldName, type Genus, type Language } from "@/lib/types";

/**
 * Bewertungsregeln (ALE-80, entschieden):
 * - Großschreibung und Leerzeichen am Rand werden ignoriert.
 * - Deutsch: eine der hinterlegten Bedeutungen genügt; ein Tippfehler bei Wörtern ab
 *   TYPO_MIN_LENGTH Zeichen zählt als richtig, die korrekte Schreibweise wird angezeigt.
 * - Lateinische Formen und englische Wörter/Formen: exakte Schreibweise,
 *   Längenzeichen (Makron, Breve) werden ignoriert.
 * - Französisch (ALE-97): exakte Schreibweise, Akzente zählen; typografische Apostrophe gelten als "'".
 */

export const TYPO_MIN_LENGTH = 5;

export interface FieldResult {
  name: FieldName;
  correct: boolean;
  typo: boolean;
  expected: string;
  given: string;
}

export interface GradeResult {
  correct: boolean;
  typo: boolean;
  expected: string;
}

export interface VocabForGrading {
  term: string;
  meanings: string[];
  wordType: string;
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
}

export type Answers = Partial<Record<FieldName, string>>;

export function normalize(s: string): string {
  return s.trim().toLocaleLowerCase("de-DE").replace(/\s+/g, " ");
}

/** Entfernt nur Makron (U+0304) und Breve (U+0306); Umlaute bleiben erhalten. */
export function stripMacrons(s: string): string {
  return s.normalize("NFD").replace(/[̄̆]/g, "").normalize("NFC");
}

function splitAlternatives(s: string): string[] {
  return s
    .split(/[/;]/)
    .map((p) => p.trim())
    .filter(Boolean);
}

const PLACEHOLDER = /^[-–—]+$/;
const DASHES = /^[-–—]+/;

/** Optimal-String-Alignment-Distanz (Levenshtein + Vertauschung benachbarter Zeichen). */
export function editDistance(a: string, b: string): number {
  const ca = Array.from(a);
  const cb = Array.from(b);
  const d: number[][] = Array.from({ length: ca.length + 1 }, (_, i) => {
    const row = new Array<number>(cb.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 0; j <= cb.length; j++) d[0][j] = j;
  for (let i = 1; i <= ca.length; i++) {
    for (let j = 1; j <= cb.length; j++) {
      const cost = ca[i - 1] === cb[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && ca[i - 1] === cb[j - 2] && ca[i - 2] === cb[j - 1]) {
        d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
  }
  return d[ca.length][cb.length];
}

function germanVariants(meaning: string): string[] {
  const base = normalize(meaning);
  const variants = new Set([base]);
  if (base.includes("(")) {
    variants.add(normalize(base.replace(/\([^)]*\)/g, " ")));
    variants.add(normalize(base.replace(/[()]/g, "")));
  }
  return [...variants].filter(Boolean);
}

export function gradeGerman(input: string, meanings: string[]): GradeResult {
  const given = normalize(input);
  const all = meanings.join(", ");
  if (!given) return { correct: false, typo: false, expected: all };

  for (const m of meanings) {
    if (germanVariants(m).includes(given)) return { correct: true, typo: false, expected: m };
  }
  for (const m of meanings) {
    for (const v of germanVariants(m)) {
      if (Array.from(v).length >= TYPO_MIN_LENGTH && editDistance(given, v) <= 1) {
        return { correct: true, typo: true, expected: m };
      }
    }
  }
  return { correct: false, typo: false, expected: all };
}

function normForm(s: string, macrons: boolean): string {
  return normalize(macrons ? stripMacrons(s) : s);
}

export function gradeExact(input: string, expected: string, opts: { macrons?: boolean } = {}): GradeResult {
  const macrons = opts.macrons ?? true;
  const given = normForm(input, macrons);
  const correct = !!given && splitAlternatives(expected).some((alt) => normForm(alt, macrons) === given);
  return { correct, typo: false, expected };
}

function stripTo(s: string): string {
  return s.startsWith("to ") ? s.slice(3) : s;
}

export function gradeEnglish(input: string, term: string): GradeResult {
  const given = stripTo(normForm(input, true));
  const correct = !!given && splitAlternatives(term).some((alt) => stripTo(normForm(alt, true)) === given);
  return { correct, typo: false, expected: term };
}

/**
 * Apostroph-Varianten (iOS setzt "’") vereinheitlichen; NFC, damit ein zerlegt eingegebener Akzent zählt.
 * Die Ligaturen œ/æ gelten wie "oe"/"ae" (auf Handy-Tastaturen schwer zu finden); Akzente zählen weiter.
 */
function normFrench(s: string): string {
  return normalize(s.normalize("NFC").replace(/[’‘ʼ´`]/g, "'"))
    .replace(/œ/g, "oe")
    .replace(/æ/g, "ae");
}

export function gradeFrench(input: string, term: string): GradeResult {
  const given = normFrench(input);
  const correct = !!given && splitAlternatives(term).some((alt) => normFrench(alt) === given);
  return { correct, typo: false, expected: term };
}

function splitForms(s: string): string[] {
  return normForm(s, true)
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean);
}

/** Stammformen ohne den angezeigten Begriff; der Begriff als erste Form wird toleriert. */
export function gradeStemForms(input: string, stemForms: string, term: string): GradeResult {
  const expected = splitForms(stemForms);
  let given = splitForms(input);
  const termNorm = normForm(term, true);
  if (given.length > 0 && given[0] === termNorm && expected[0] !== termNorm) given = given.slice(1);

  let i = 0;
  for (const form of expected) {
    if (PLACEHOLDER.test(form)) {
      if (i < given.length && PLACEHOLDER.test(given[i])) i++;
      continue;
    }
    if (given[i] !== form) return { correct: false, typo: false, expected: stemForms };
    i++;
  }
  return { correct: given.length > 0 && i === given.length, typo: false, expected: stemForms };
}

/**
 * Voller Genitiv exakt; abgekürzter Genitiv ("-ī") nur, wenn die Eingabe mit dem Wortanfang des Begriffs
 * (Begriff ohne die letzten 2 Buchstaben, mindestens 2) beginnt und auf die Endung endet.
 */
export function gradeGenitive(input: string, genitive: string, term: string): GradeResult {
  const stored = normForm(genitive, true);
  const given = normForm(input, true);
  if (!DASHES.test(stored)) return gradeExact(input, genitive);

  const ending = stored.replace(DASHES, "");
  if (!given) return { correct: false, typo: false, expected: genitive };
  if (DASHES.test(given) && given.replace(DASHES, "") === ending) return { correct: true, typo: false, expected: genitive };

  const termNorm = normForm(term, true);
  const stem = termNorm.slice(0, Math.max(2, termNorm.length - 2));
  const correct = given.length > ending.length && given.endsWith(ending) && stem.length >= 2 && given.startsWith(stem);
  return { correct, typo: false, expected: genitive };
}

export function gradeGenus(input: string, genus: string): GradeResult {
  const given = normalize(input).replace(/\./g, "");
  const key = normalize(genus).charAt(0) as Genus;
  return { correct: !!given && (GENUS_WORDS[key] ?? []).includes(given), typo: false, expected: genus };
}

/** Pflichtfelder je Sprache und Wortart. Felder ohne hinterlegten Wert werden nicht abgefragt. */
export function requiredFields(v: VocabForGrading, language: Language): FieldName[] {
  if (language === "latein") {
    const fields: FieldName[] = ["meaning"];
    if (v.wordType === "verb" && v.stemForms?.trim()) fields.push("stemForms");
    if (v.wordType === "noun") {
      if (v.genitive?.trim()) fields.push("genitive");
      if (v.genus?.trim()) fields.push("genus");
    }
    return fields;
  }
  const fields: FieldName[] = ["term"];
  if (language === "franzoesisch") {
    if (v.wordType === "noun" && v.genus?.trim()) fields.push("genus");
    return fields;
  }
  if (v.irregular) {
    if (v.simplePast?.trim()) fields.push("simplePast");
    if (v.pastParticiple?.trim()) fields.push("pastParticiple");
  }
  return fields;
}

function gradeField(name: FieldName, v: VocabForGrading, given: string, language: Language): GradeResult {
  switch (name) {
    case "meaning":
      return gradeGerman(given, v.meanings);
    case "term":
      return language === "franzoesisch" ? gradeFrench(given, v.term) : gradeEnglish(given, v.term);
    case "stemForms":
      return gradeStemForms(given, v.stemForms ?? "", v.term);
    case "genitive":
      return gradeGenitive(given, v.genitive ?? "", v.term);
    case "genus":
      return gradeGenus(given, v.genus ?? "");
    case "simplePast":
      return gradeExact(given, v.simplePast ?? "");
    case "pastParticiple":
      return gradeExact(given, v.pastParticiple ?? "");
  }
}

export function gradeCard(v: VocabForGrading, language: Language, answers: Answers) {
  const fields: FieldResult[] = requiredFields(v, language).map((name) => {
    const given = answers[name] ?? "";
    return { name, given, ...gradeField(name, v, given, language) };
  });
  return { correct: fields.every((f) => f.correct), fields };
}
