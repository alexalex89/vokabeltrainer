import { NOUN_KEYS, PARADIGM_LABELS, VERB_KEYS, describe, generate, isVerbParadigm, type FeatureKey, type Lexeme, type Paradigm } from "@/lib/latin/forms";
import { IRREGULAR_VERB_PARADIGMS, LEITNER_SKILL_KEYS, featuresForParadigm, leitnerSkillUnlocked, unlockedFrom, type LeitnerSkillKey, type Unlocked } from "@/lib/latin/skills";

/**
 * Mustertabellen (ALE-102): pro Paradigma ein festes, selbst gewähltes Beispielwort – dieselben Wörter wie in den
 * Regeltexten (lib/latin/rules.ts). Die Formen erzeugt der Generator; nichts ist von Hand geschrieben oder aus einem Buch.
 */

interface PatternWord {
  lexeme: Lexeme;
  term: string;
  meaning: string;
  /** Unterscheidet die Neutrum-Tabelle von der Haupttabelle derselben Deklination. */
  label: string;
}

const word = (paradigm: Paradigm, stem: string, lemma: string, term: string, meaning: string, neuter = false): PatternWord => ({
  lexeme: { vocabId: `pattern:${lemma}`, paradigm, stem, lemma, flags: neuter ? ["neuter"] : [] },
  term,
  meaning,
  label: neuter ? `${PARADIGM_LABELS[paradigm]} (Neutrum)` : PARADIGM_LABELS[paradigm],
});

/** Reihenfolge: Deklinationen, dann Konjugationen wie im Katalog; Neutra direkt nach ihrer Deklination. */
const PATTERN_WORDS: readonly PatternWord[] = [
  word("decl-a", "amic", "amica", "amīca", "Freundin"),
  word("decl-o", "hort", "hortus", "hortus", "Garten"),
  word("decl-o", "templ", "templum", "templum", "Tempel", true),
  word("decl-kons", "victor", "victor", "victor", "Sieger"),
  word("decl-kons", "corpor", "corpus", "corpus", "Körper", true),
  word("conj-a", "voc", "vocare", "vocāre", "rufen"),
  word("conj-e", "mon", "monere", "monēre", "mahnen"),
  word("conj-i", "aud", "audire", "audīre", "hören"),
  word("conj-kons", "leg", "legere", "legere", "lesen"),
  word("conj-kons-i", "cap", "capere", "capere", "fangen, nehmen"),
  word("esse", "", "esse", "esse", "sein"),
  word("posse", "", "posse", "posse", "können"),
];

export interface PatternRow {
  key: FeatureKey;
  label: string;
  /** Bei unregelmäßigen Formen und Formen ohne sichtbare Endung (victor, corpus) die ganze Form, `ending` leer. */
  stem: string;
  ending: string;
  isNew: boolean;
}

export interface PatternTable {
  /** Eindeutig auch bei zwei Tabellen einer Deklination (Neutrum). */
  id: string;
  paradigm: Paradigm;
  label: string;
  term: string;
  meaning: string;
  irregular: boolean;
  isNew: boolean;
  rows: PatternRow[];
}

const isIrregular = (p: Paradigm) => (IRREGULAR_VERB_PARADIGMS as readonly string[]).includes(p);

/**
 * Stamm|Endung (ALE-102): getrennt nur, wenn die Form mit dem Stamm beginnt und eine Endung übrig bleibt. Der Nom. Sg.
 * kommt bei o- und kons. Deklination aus dem Lemma (hortus, victor, corpus), ist also nicht immer Stamm + Endung.
 */
export function splitForm(lex: Lexeme, form: string): { stem: string; ending: string } {
  if (isIrregular(lex.paradigm) || !lex.stem || !form.startsWith(lex.stem) || form === lex.stem) return { stem: form, ending: "" };
  return { stem: lex.stem, ending: form.slice(lex.stem.length) };
}

/** Markierungen einer Lektion; ohne sie ist nichts neu (Nachschlagen). */
export interface LessonNews {
  paradigms: ReadonlySet<Paradigm>;
  rows: ReadonlyMap<Paradigm, ReadonlySet<FeatureKey>>;
  skills: readonly LeitnerSkillKey[];
}

/**
 * Mustertabellen mit den freigeschalteten Zeilen (wie `formTable`: Filter über `featuresForParadigm`, also esse/posse
 * immer mit allen sechs Personen). Tabellen gesperrter Paradigmen und leere Tabellen fallen weg.
 */
export function patternTables(unlocked: Unlocked, news?: LessonNews): PatternTable[] {
  return PATTERN_WORDS.flatMap(({ lexeme, term, meaning, label }) => {
    const { paradigm } = lexeme;
    const free = featuresForParadigm(paradigm, unlocked);
    const newKeys = news?.rows.get(paradigm);
    const rows = generate(lexeme)
      .filter((f) => free.has(f.key))
      .map((f) => ({ key: f.key, label: describe(f.key), ...splitForm(lexeme, f.form), isNew: !!newKeys?.has(f.key) }));
    if (!rows.length) return [];
    const isNew = !!news?.paradigms.has(paradigm);
    return [{ id: lexeme.vocabId, paradigm, label, term, meaning, irregular: isIrregular(paradigm), isNew, rows }];
  });
}

const NOTHING_UNLOCKED: Unlocked = { all: false, skills: new Set(), features: new Set(), paradigms: new Set() };

/** Merkmale der Wortart, die es in Tabellen gibt (Verben: Personen, Substantive: Kasus). */
const kindKeys = (p: Paradigm): readonly FeatureKey[] => (isVerbParadigm(p) ? VERB_KEYS : NOUN_KEYS);

type LessonSkills = { skills: readonly string[] };

/**
 * „Neu in Lektion X“ (ALE-102) aus den berechneten Freischaltungen, nicht aus den angehakten Schlüsseln: So zählen die
 * Rückfallregel, die Sammel-Schlüssel und esse/posse ohne Sonderfälle. `earlier` sind die Lektionen vor X in der
 * Reihenfolge der Startseite, nur solche mit bekannter Fertigkeit – eine Lektion ohne würde `unlockedFrom` auf „alles
 * frei“ setzen; aus demselben Grund ist vor der ersten Lektion nichts frei statt `unlockedFrom([])`.
 * Neue Zeilen nur aus den Merkmalen der eigenen Wortart: `featuresForParadigm` liefert für regelmäßige Wortarten alle
 * freien Merkmale, Verben und Substantive gemischt.
 */
export function lessonNews(earlier: readonly LessonSkills[], lesson: LessonSkills): LessonNews {
  const before = earlier.length ? unlockedFrom(earlier) : NOTHING_UNLOCKED;
  const upTo = unlockedFrom([...earlier, lesson]);
  const paradigms = new Set([...upTo.paradigms].filter((p) => !before.paradigms.has(p)));
  const rows = new Map<Paradigm, ReadonlySet<FeatureKey>>();
  for (const p of upTo.paradigms) {
    const now = featuresForParadigm(p, upTo);
    const then = featuresForParadigm(p, before);
    const added = kindKeys(p).filter((k) => now.has(k) && !then.has(k));
    if (added.length) rows.set(p, new Set(added));
  }
  const skills = LEITNER_SKILL_KEYS.filter((k) => leitnerSkillUnlocked(k, upTo) && !leitnerSkillUnlocked(k, before));
  return { paradigms, rows, skills };
}

/** Mustertabellen der Lektionsseite: nur Paradigmen mit neuen Zeilen oder neue Paradigmen, gezeigt wird der Stand des Lernenden. */
export function lessonPatternTables(news: LessonNews, unlocked: Unlocked): PatternTable[] {
  return patternTables(unlocked, news).filter((t) => t.isNew || t.rows.some((r) => r.isNew));
}
