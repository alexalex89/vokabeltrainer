import { analyze, describe, formOf, isNounKey, isVerbKey, isVerbParadigm, plain, type FeatureKey, type Lexeme } from "@/lib/latin/forms";
import { featuresFor, type Unlocked } from "@/lib/latin/skills";
import { isFeatureKey, validKeys } from "@/lib/latin/tasks";
import { parseHeadword } from "@/lib/latin/stems";
import { bookForms } from "@/lib/study";

/**
 * KI-Lateintexte (ALE-105): Struktur eines Textes und seine Prüfung. Die KI liefert je Wort Form, Vokabel, Bestimmung und
 * Satzgliedrolle; geprüft wird jede Form mit dem Generator (lib/latin/forms.ts) und die Kongruenz je Teilsatz.
 *
 * Nur Wörter aus dem Buch (Entscheidung im Issue): Jedes Wort muss eine Vokabel des Buchs sein und prüfbar – Verben und
 * Substantive mit eindeutiger Klassifikation, sonstige Wörter in der Form des Kopfworts. Alles andere ist ein Fehler, ein
 * Text mit Fehlern lässt sich nicht freigeben. Wörter außerhalb der gewählten Lektionen bekommen eine Fußnote mit der
 * Lernform aus der Vokabel.
 *
 * Regeln wie bei den Mustersätzen (`isValid` in lib/latin/sentences.ts): posse nie als Prädikat (bräuchte einen
 * Infinitiv), esse ohne Objekte; dazu Prädikatsnomen nur bei esse.
 */

export const TEXT_ROLES = ["subjekt", "praedikat", "akk-objekt", "dat-objekt", "praedikatsnomen", "sonstiges"] as const;
export type TextRole = (typeof TEXT_ROLES)[number];

export const TEXT_ROLE_LABELS: Record<TextRole, string> = {
  subjekt: "Subjekt",
  praedikat: "Prädikat",
  "akk-objekt": "Akkusativ-Objekt",
  "dat-objekt": "Dativ-Objekt",
  praedikatsnomen: "Prädikatsnomen",
  sonstiges: "sonstiges Wort",
};

export const PUNCTUATION = ["", ",", ".", "?", "!", ":", ";"] as const;
export type Punct = (typeof PUNCTUATION)[number];

export const TEXT_STATUSES = ["draft", "released"] as const;
export type TextStatus = (typeof TEXT_STATUSES)[number];

/** Grenzen für gespeicherte und erzeugte Texte. */
export const TEXT_LIMITS = { sentences: 12, wordsPerSentence: 30, form: 40, wordId: 64, clauses: 10, title: 120, translation: 4000, lessons: 30 } as const;

export interface TextWord {
  form: string;
  /** Vokabel-Id; null, wenn die KI kein Wort aus der Liste angegeben hat. */
  wordId: string | null;
  key: FeatureKey | null;
  role: TextRole;
  /** Teilsatz innerhalb des Satzes (1, 2, …); die Kongruenz gilt je Teilsatz. */
  clause: number;
  /** Satzzeichen direkt nach dem Wort. */
  punct: Punct;
}

export interface TextContent {
  title: string;
  sentences: { words: TextWord[] }[];
  translation: string;
}

/** Eine Vokabel des Buchs mit ihrer Klassifikation (lexeme null: nicht prüfbar, Grund in reason). */
export interface BookWord {
  vocabId: string;
  lessonId: string;
  term: string;
  wordType: string;
  meanings: string[];
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
  lexeme: Lexeme | null;
  reason: string | null;
}

export interface Book {
  words: ReadonlyMap<string, BookWord>;
  selectedLessonIds: ReadonlySet<string>;
  /** Freigeschaltete Grammatik der gewählten Lektionen (`unlockedFrom`). */
  unlocked: Unlocked;
}

export interface TextIssue {
  sentence: number;
  /** Wort im Satz; null bei Fehlern eines ganzen Teilsatzes. */
  word: number | null;
  message: string;
}

export interface Footnote {
  n: number;
  vocabId: string;
  learningForm: string;
  meanings: string[];
}

export interface TextCheck {
  ok: boolean;
  issues: TextIssue[];
  footnotes: Footnote[];
  /** Fußnotennummer je Satz und Wort. */
  footnoteOf: (number | null)[][];
}

const quote = (s: string) => `„${s}“`;
const isVerbWord = (bw: BookWord) => bw.wordType === "verb";
const isNounOrVerb = (bw: BookWord) => bw.wordType === "verb" || bw.wordType === "noun";

/** Lernform wie im Buch: „servus, servī m.“, „laudāre, laudō“. */
export function learningForm(bw: BookWord): string {
  return bw.term.trim() + bookForms(bw);
}

/**
 * Gültige Schreibweisen eines sonstigen Wortes: das Kopfwort ohne Längenzeichen und ohne Klammerzusatz („ad (+ Akk.)“),
 * Alternativen mit „/“. Leer, wenn es sich nicht prüfen lässt: Angaben nach einem Komma („bonus, a, um“, „hic, haec, hoc“)
 * zeigen ein deklinierbares Wort an, dessen Formen und Kongruenz der Generator nicht kennt; Ausdrücke aus mehreren Wörtern
 * passen nicht auf ein Wort im Text.
 */
export function otherForms(term: string): string[] {
  const head = parseHeadword(term);
  if (head.genitive) return [];
  const forms = head.lemma
    .replace(/\([^)]*\)/g, "")
    .split("/")
    .map((x) => plain(x));
  return forms.some((f) => !f || /\s/.test(f)) ? [] : forms;
}

const CASE_OF_ROLE: Partial<Record<TextRole, { prefix: string; label: string }>> = {
  subjekt: { prefix: "nom.", label: "Nominativ" },
  praedikatsnomen: { prefix: "nom.", label: "Nominativ" },
  "akk-objekt": { prefix: "akk.", label: "Akkusativ" },
  "dat-objekt": { prefix: "dat.", label: "Dativ" },
};

interface Checked {
  word: TextWord;
  bw: BookWord;
  index: number;
}

/** Prüft ein Wort; liefert es zurück, wenn Form und Bestimmung stimmen (für die Kongruenz). */
function checkWord(tw: TextWord, index: number, sentence: number, book: Book, issues: TextIssue[]): Checked | null {
  const issue = (message: string) => issues.push({ sentence, word: index, message });
  const bw = tw.wordId ? book.words.get(tw.wordId) : undefined;
  if (!bw) {
    issue(`${quote(tw.form)} steht nicht im Buch.`);
    return null;
  }
  if (!isNounOrVerb(bw)) {
    if (tw.key !== null) issue(`${quote(tw.form)} (${bw.term}) hat keine Bestimmung.`);
    if (tw.role !== "sonstiges") issue(`${quote(tw.form)} (${bw.term}): Rolle ${TEXT_ROLE_LABELS[tw.role]} passt nicht, nur Verben und Substantive sind Satzglieder.`);
    const forms = otherForms(bw.term);
    if (!forms.length) issue(`${quote(tw.form)} (${bw.term}) ist nicht prüfbar: deklinierbares Wort oder Ausdruck aus mehreren Wörtern.`);
    else if (!forms.includes(plain(tw.form))) issue(`${quote(tw.form)} passt nicht zu ${bw.term}, erwartet ${forms.map(quote).join(" oder ")}.`);
    return null;
  }
  const lex = bw.lexeme;
  if (!lex) {
    issue(`${quote(tw.form)} (${bw.term}) ist nicht prüfbar: ${bw.reason ?? "Wort nicht klassifiziert"}.`);
    return null;
  }
  if (tw.role === "sonstiges") issue(`${quote(tw.form)} (${bw.term}) braucht eine Satzgliedrolle.`);
  const possible = analyze(tw.form, [lex]).map((a) => describe(a.key));
  const hint = possible.length ? ` ${quote(tw.form)} wäre ${possible.join(" oder ")}.` : "";
  if (tw.key === null || !validKeys(lex).includes(tw.key)) {
    issue(`${quote(tw.form)} (${bw.term}): Bestimmung fehlt oder passt nicht zum Wort.${hint}`);
    return null;
  }
  const expected = formOf(lex, tw.key)!;
  if (expected !== plain(tw.form)) {
    issue(`${quote(tw.form)} ist nicht ${describe(tw.key)} von ${bw.term}, richtig wäre ${quote(expected)}.${hint}`);
    return null;
  }
  if (!featuresFor(lex, book.unlocked).has(tw.key)) issue(`${quote(tw.form)} (${describe(tw.key)}) ist in den gewählten Lektionen noch nicht dran.`);

  if (isVerbWord(bw)) {
    if (tw.role !== "praedikat") issue(`${quote(tw.form)} ist ein Verb und kann nur Prädikat sein.`);
  } else if (tw.role === "praedikat") {
    issue(`${quote(tw.form)} ist ein Substantiv und kann nicht Prädikat sein.`);
  } else {
    const c = CASE_OF_ROLE[tw.role];
    if (c && !tw.key.startsWith(c.prefix)) issue(`${quote(tw.form)} ist ${describe(tw.key)}; ${TEXT_ROLE_LABELS[tw.role]} steht im ${c.label}.`);
  }
  return { word: tw, bw, index };
}

const numerus = (key: FeatureKey) => (key.endsWith("pl") ? "pl" : "sg");
const NUMERUS_LABEL = { sg: "Singular", pl: "Plural" } as const;

/** Kongruenz und Prädikat-Regeln eines Teilsatzes (nur mit geprüften Wörtern). */
function checkClause(clause: number, all: readonly TextWord[], checked: readonly Checked[], sentence: number, issues: TextIssue[]) {
  const label = all.some((w) => w.clause !== clause) ? `Teilsatz ${clause}: ` : "";
  const issue = (message: string, word: number | null = null) => issues.push({ sentence, word, message: label + message });
  const predicates = all.filter((w) => w.role === "praedikat").length;
  if (predicates !== 1) {
    issue(`genau ein Prädikat erwartet, gefunden ${predicates}.`);
    return;
  }
  const verb = checked.find((c) => c.word.role === "praedikat" && isVerbWord(c.bw));
  if (!verb || !verb.bw.lexeme || !isVerbParadigm(verb.bw.lexeme.paradigm) || !isVerbKey(verb.word.key)) return;
  const paradigm = verb.bw.lexeme.paradigm;
  if (paradigm === "posse") issue(`${quote(verb.word.form)}: posse braucht einen Infinitiv und ist in den Texten nicht vorgesehen.`, verb.index);
  if (paradigm === "esse" && all.some((w) => w.role === "akk-objekt" || w.role === "dat-objekt")) issue(`${quote(verb.word.form)}: esse steht ohne Objekt.`, verb.index);
  if (paradigm !== "esse" && all.some((w) => w.role === "praedikatsnomen")) issue(`Prädikatsnomen nur bei esse, Prädikat ist ${quote(verb.word.form)}.`);
  for (const pn of checked.filter((c) => c.word.role === "praedikatsnomen" && isNounKey(c.word.key))) {
    if (numerus(pn.word.key!) !== numerus(verb.word.key)) issue(`Prädikatsnomen ${quote(pn.word.form)} (${describe(pn.word.key!)}) passt im Numerus nicht zu ${quote(verb.word.form)}.`, pn.index);
  }

  const subjects = checked.filter((c) => c.word.role === "subjekt" && isNounKey(c.word.key));
  if (!subjects.length) return;
  const vKey = verb.word.key;
  const wanted = subjects.length > 1 ? "pl" : numerus(subjects[0].word.key!);
  if (vKey[0] !== "3" || numerus(vKey) !== wanted) {
    const subject = subjects.map((s) => quote(s.word.form)).join(" und ");
    issue(`Kongruenz: Zum Subjekt ${subject} gehört die 3. Person ${NUMERUS_LABEL[wanted]}, ${quote(verb.word.form)} ist ${describe(vKey)}.`, verb.index);
  }
}

/** Prüft einen Text gegen das Buch und die Grammatik der gewählten Lektionen. */
export function checkText(content: TextContent, book: Book): TextCheck {
  const issues: TextIssue[] = [];
  const footnotes: Footnote[] = [];
  const footnoteOf: (number | null)[][] = [];
  content.sentences.forEach((s, si) => {
    const checked: Checked[] = [];
    const notes: (number | null)[] = [];
    s.words.forEach((tw, wi) => {
      const c = checkWord(tw, wi, si, book, issues);
      if (c) checked.push(c);
      const bw = tw.wordId ? book.words.get(tw.wordId) : undefined;
      if (bw && !book.selectedLessonIds.has(bw.lessonId)) {
        let note = footnotes.find((f) => f.vocabId === bw.vocabId);
        if (!note) {
          note = { n: footnotes.length + 1, vocabId: bw.vocabId, learningForm: learningForm(bw), meanings: bw.meanings };
          footnotes.push(note);
        }
        notes.push(note.n);
      } else notes.push(null);
    });
    footnoteOf.push(notes);
    const clauses = [...new Set(s.words.map((w) => w.clause))].sort((a, b) => a - b);
    for (const clause of clauses) {
      checkClause(
        clause,
        s.words.filter((w) => w.clause === clause),
        checked.filter((c) => c.word.clause === clause),
        si,
        issues,
      );
    }
  });
  return { ok: issues.length === 0, issues, footnotes, footnoteOf };
}

export interface LearnerText {
  id: string;
  title: string;
  translation: string;
  sentences: { form: string; punct: Punct; footnote: number | null }[][];
  footnotes: { n: number; learningForm: string; meanings: string[] }[];
}

/** Was Lernende sehen: Formen, Satzzeichen und Fußnoten – keine Bestimmungen, Rollen oder Vokabel-Ids. */
export function learnerView(id: string, content: TextContent, check: TextCheck): LearnerText {
  return {
    id,
    title: content.title,
    translation: content.translation,
    sentences: content.sentences.map((s, si) => s.words.map((w, wi) => ({ form: w.form, punct: w.punct, footnote: check.footnoteOf[si]?.[wi] ?? null }))),
    footnotes: check.footnotes.map(({ n, learningForm, meanings }) => ({ n, learningForm, meanings })),
  };
}

type Parsed<T> = { ok: true; value: T } | { ok: false; error: string };

const isRole = (v: unknown): v is TextRole => typeof v === "string" && (TEXT_ROLES as readonly string[]).includes(v);
const isPunct = (v: unknown): v is Punct => typeof v === "string" && (PUNCTUATION as readonly string[]).includes(v);

function parseWord(x: unknown): TextWord | null {
  if (typeof x !== "object" || x === null) return null;
  const o = x as Record<string, unknown>;
  if (typeof o.form !== "string" || !o.form.trim() || o.form.length > TEXT_LIMITS.form) return null;
  if (o.wordId !== null && (typeof o.wordId !== "string" || !o.wordId || o.wordId.length > TEXT_LIMITS.wordId)) return null;
  if (o.key !== null && !isFeatureKey(o.key)) return null;
  if (!isRole(o.role) || !isPunct(o.punct)) return null;
  if (typeof o.clause !== "number" || !Number.isInteger(o.clause) || o.clause < 1 || o.clause > TEXT_LIMITS.clauses) return null;
  return { form: o.form.trim(), wordId: o.wordId as string | null, key: o.key as FeatureKey | null, role: o.role, clause: o.clause, punct: o.punct };
}

/** Prüft Form und Grenzen eines Textes (Titel, Sätze, Wörter, Übersetzung); die Grammatik prüft `checkText`. */
export function parseTextContent(body: unknown): Parsed<TextContent> {
  if (typeof body !== "object" || body === null) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.title !== "string" || !b.title.trim() || b.title.length > TEXT_LIMITS.title) return { ok: false, error: `title is required (max ${TEXT_LIMITS.title})` };
  if (typeof b.translation !== "string" || !b.translation.trim() || b.translation.length > TEXT_LIMITS.translation) {
    return { ok: false, error: `translation is required (max ${TEXT_LIMITS.translation})` };
  }
  if (!Array.isArray(b.sentences) || b.sentences.length < 1 || b.sentences.length > TEXT_LIMITS.sentences) {
    return { ok: false, error: `sentences must be a list of 1 to ${TEXT_LIMITS.sentences}` };
  }
  const sentences: TextContent["sentences"] = [];
  for (const s of b.sentences as unknown[]) {
    const words = typeof s === "object" && s !== null ? (s as Record<string, unknown>).words : undefined;
    if (!Array.isArray(words) || words.length < 1 || words.length > TEXT_LIMITS.wordsPerSentence) {
      return { ok: false, error: `each sentence needs 1 to ${TEXT_LIMITS.wordsPerSentence} words` };
    }
    const parsed = words.map(parseWord);
    if (parsed.some((w) => w === null)) return { ok: false, error: "each word needs form, wordId, key, role, clause and punct" };
    sentences.push({ words: parsed as TextWord[] });
  }
  return { ok: true, value: { title: b.title.trim(), translation: b.translation.trim(), sentences } };
}

/** Lektions-Ids aus einem Body: 1 bis `TEXT_LIMITS.lessons` verschiedene, nicht leere Strings. */
export function parseLessonIds(v: unknown): Parsed<string[]> {
  if (!Array.isArray(v) || v.length < 1 || v.length > TEXT_LIMITS.lessons || !v.every((x) => typeof x === "string" && x.length > 0 && x.length <= TEXT_LIMITS.wordId)) {
    return { ok: false, error: `lessonIds must be a list of 1 to ${TEXT_LIMITS.lessons} ids` };
  }
  if (new Set(v).size !== v.length) return { ok: false, error: "lessonIds must be distinct" };
  return { ok: true, value: v as string[] };
}
