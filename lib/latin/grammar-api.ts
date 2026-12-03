import { prisma } from "@/lib/prisma";
import type { Prisma } from "@/prisma/generated/prisma/client/client";
import { LESSON_ORDER, visibleLessonWhere, type Learner } from "@/lib/learner";
import { syncLexemes, toLexeme, type LexemeConfirmation } from "@/lib/latin/lexemes";
import { FLAGS, NOUN_PARADIGMS, PARADIGM_LABELS, VERB_PARADIGMS, formTable, isNounKey, isVerbKey, isVerbParadigm, type FeatureKey, type Flag, type Lexeme, type Paradigm, type TableRow } from "@/lib/latin/forms";
import { availableTopics, isFeatureKey, isTaskType, isTopicAvailable, isTopicSkill, knownKeys, skillFits, topicCovers, topicOfSkill, validKeys, type TaskEntry, type TaskType, type Topic, type TopicSkill } from "@/lib/latin/tasks";
import { LEITNER_SKILL_KEYS, SKILL_KEYS, featuresFor, isSkillKey, leitnerSkillUnlocked, unlockedFrom, unlockedSkillsFor, type SkillKey, type Unlocked } from "@/lib/latin/skills";
import { lessonNews, lessonPatternTables, patternTables, type LessonNews, type PatternTable } from "@/lib/latin/patterns";
import { rulesFor, type RuleView } from "@/lib/latin/rules";
import { splitMeanings } from "@/lib/vocab-input";
import { progressKey, type ProgressRow } from "@/lib/latin/due";

/** Datenzugriff und Eingabeprüfung für /api/grammar/* (ALE-99); die Route-Dateien exportieren nur Handler. */

const VOCAB_SELECT = { id: true, term: true, meanings: true, stemForms: true, genitive: true, genus: true, wordType: true } as const;

/** Latein-Lektionen, die der Benutzer sieht. */
function latinLessons(learner: Learner) {
  return { ...visibleLessonWhere(learner), textbook: { language: "latein" } };
}

/** Übbare Wörter (Status ok) aus den sichtbaren Latein-Lektionen. */
export async function loadEntries(learner: Learner): Promise<TaskEntry[]> {
  return entriesWhere({ lesson: latinLessons(learner) });
}

/** Übbare Wörter einer Lektionsauswahl, frisch klassifiziert. */
async function entriesWhere(where: Prisma.VocabWhereInput): Promise<TaskEntry[]> {
  const vocabs = await prisma.vocab.findMany({
    where: { ...where, wordType: { in: ["verb", "noun"] } },
    select: VOCAB_SELECT,
    orderBy: [{ position: "asc" }, { createdAt: "asc" }],
  });
  const states = await syncLexemes(vocabs);
  const entries: TaskEntry[] = [];
  for (const v of vocabs) {
    const lexeme = toLexeme(v, states.get(v.id));
    if (lexeme) entries.push({ lexeme, word: { vocabId: v.id, term: v.term, meanings: splitMeanings(v.meanings) } });
  }
  return entries;
}

/**
 * Freigeschaltete Grammatik (ALE-100): Fertigkeiten der für den Benutzer sichtbaren Latein-Lektionen, dieselbe Regel
 * wie `loadEntries`. Wird bei jeder Anfrage neu ermittelt, nie vom Client übernommen.
 */
export async function loadUnlocked(learner: Learner): Promise<Unlocked> {
  return unlockedFrom(await loadLatinLessons(learner));
}

interface LatinLesson {
  id: string;
  name: string;
  textbookId: string;
  textbookName: string;
  skills: string[];
}

/** Sichtbare Latein-Lektionen mit ihren Fertigkeiten, in der Reihenfolge der Startseite (ALE-102: „neu in Lektion X“). */
async function loadLatinLessons(learner: Learner): Promise<LatinLesson[]> {
  const lessons = await prisma.lesson.findMany({
    where: latinLessons(learner),
    orderBy: LESSON_ORDER,
    select: { id: true, name: true, textbookId: true, textbook: { select: { name: true } }, skills: { select: { skillKey: true } } },
  });
  return lessons.map((l) => ({ id: l.id, name: l.name, textbookId: l.textbookId, textbookName: l.textbook.name, skills: l.skills.map((s) => s.skillKey) }));
}

/** Lernstand pro Fertigkeit und Modus (ALE-101) als Map `progressKey(skill, mode)` → Zustand. */
export async function loadGrammarProgress(userId: string): Promise<Map<string, ProgressRow>> {
  const rows = await prisma.grammarProgress.findMany({ where: { userId } });
  return new Map(rows.map((r) => [progressKey(r.skillKey, r.mode), r]));
}

export type LoadedLexeme = { found: false } | { found: true; lexeme: Lexeme | null };

/** Ein Wort aus den sichtbaren Latein-Lektionen, frisch klassifiziert (zustandslose Bewertung). */
export async function loadLexeme(learner: Learner, vocabId: string): Promise<LoadedLexeme> {
  const vocab = await prisma.vocab.findFirst({ where: { id: vocabId, lesson: latinLessons(learner) }, select: VOCAB_SELECT });
  if (!vocab) return { found: false };
  const states = await syncLexemes([vocab]);
  return { found: true, lexeme: toLexeme(vocab, states.get(vocab.id)) };
}

export interface GrammarAnswer {
  vocabId: string;
  taskType: TaskType;
  skillKey: TopicSkill;
  key: FeatureKey;
  /** Bestimmen: angetippte Merkmale; Bilden/Kette: Eingabe. */
  answer: string | string[];
}

export const MAX_INPUT_LENGTH = 100;

export const WORD_NOT_USABLE_MESSAGE = "Dieses Wort wird gerade nicht geübt (die Vokabel wurde geändert). Weiter mit der nächsten Aufgabe.";

/** Prüft Form und Typen des Bodys; ob Merkmal und Fertigkeit zum Wort passen, prüft `checkAgainstLexeme`. */
export function parseGrammarAnswer(body: unknown): { ok: true; value: GrammarAnswer } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.vocabId !== "string" || !b.vocabId) return { ok: false, error: "vocabId is required" };
  if (!isTaskType(b.taskType)) return { ok: false, error: "taskType must be identify, build or chain" };
  if (!isTopicSkill(b.skillKey)) return { ok: false, error: "unknown skillKey" };
  if (!isFeatureKey(b.key)) return { ok: false, error: "unknown key" };
  if (b.taskType === "identify") {
    const a = b.answer;
    if (!Array.isArray(a) || a.length > 6 || !a.every(isFeatureKey) || new Set(a).size !== a.length) {
      return { ok: false, error: "answer must be a list of distinct feature keys" };
    }
    return { ok: true, value: { vocabId: b.vocabId, taskType: b.taskType, skillKey: b.skillKey, key: b.key, answer: a } };
  }
  if (typeof b.answer !== "string" || b.answer.length > MAX_INPUT_LENGTH) return { ok: false, error: `answer must be a string (max ${MAX_INPUT_LENGTH})` };
  return { ok: true, value: { vocabId: b.vocabId, taskType: b.taskType, skillKey: b.skillKey, key: b.key, answer: b.answer } };
}

/** Fehlermeldung, wenn Fertigkeit oder Merkmal nicht zum Wort passen (z. B. Sg. bei einem Pluralwort). */
export function checkAgainstLexeme(a: GrammarAnswer, lex: Lexeme): string | null {
  if (!skillFits(a.skillKey, lex)) return "skillKey does not fit the word";
  const keys: readonly string[] = validKeys(lex);
  if (!keys.includes(a.key)) return "key does not fit the word";
  // Chips: alle sechs der Wortart (auch Sg. bei Pluralwörtern, das ist dann eine falsche Antwort)
  const sameKind = isVerbParadigm(lex.paradigm) ? isVerbKey : isNounKey;
  if (Array.isArray(a.answer) && !a.answer.every((k) => sameKind(k))) return "answer does not fit the word";
  return null;
}

export const GRAMMAR_LOCKED_MESSAGE = "Diese Grammatik ist für dich gerade nicht freigeschaltet (die Freigabe wurde geändert). Weiter mit der nächsten Aufgabe.";

/** Ist die Aufgabe für den Benutzer freigeschaltet? Thema, Wortart und Merkmal (ALE-100). */
export function isAnswerUnlocked(a: GrammarAnswer, lex: Lexeme, unlocked: Unlocked): boolean {
  return isTopicAvailable(topicOfSkill(a.skillKey), unlocked) && featuresFor(lex, unlocked).has(a.key);
}

export interface SkippedWord {
  id: string;
  term: string;
  status: "unsure" | "excluded";
  reason: string;
  /** Felder für das Bestätigen (ALE-101): Paradigma-Auswahl nach Wortart, Stamm-Vorschlag und Vorschau im Browser. */
  wordType: string;
  genus: string | null;
  genitive: string | null;
  stemForms: string | null;
}

/** Admin-Liste einer Latein-Lektion: übersprungene Wörter mit Grund (unsichere lassen sich bestätigen, ALE-101); sonstige Wörter nur als Anzahl. */
export async function lessonGrammarReport(lessonId: string) {
  const vocabs = await prisma.vocab.findMany({ where: { lessonId }, select: VOCAB_SELECT, orderBy: [{ position: "asc" }, { createdAt: "asc" }] });
  const states = await syncLexemes(vocabs);
  const skipped: SkippedWord[] = [];
  let usable = 0;
  let other = 0;
  for (const v of vocabs) {
    const s = states.get(v.id);
    if (s?.status === "ok") usable++;
    else if (v.wordType !== "verb" && v.wordType !== "noun") other++;
    else {
      const status = s?.status === "excluded" ? "excluded" : "unsure";
      skipped.push({ id: v.id, term: v.term, status, reason: s?.reason ?? "", wordType: v.wordType, genus: v.genus, genitive: v.genitive, stemForms: v.stemForms });
    }
  }
  return { usable, other, skipped };
}

export type LessonSkillsResult = { status: "ok"; skills: SkillKey[] } | { status: "no-lesson" } | { status: "not-latin" };

/** Angehakte Fertigkeiten einer Lektion (ALE-100, Admin), in Katalog-Reihenfolge; unbekannte Schlüssel fallen weg. */
export async function lessonSkills(lessonId: string): Promise<LessonSkillsResult> {
  const lesson = await prisma.lesson.findUnique({
    where: { id: lessonId },
    select: { textbook: { select: { language: true } }, skills: { select: { skillKey: true } } },
  });
  if (!lesson) return { status: "no-lesson" };
  if (lesson.textbook.language !== "latein") return { status: "not-latin" };
  const set = new Set(lesson.skills.map((s) => s.skillKey));
  return { status: "ok", skills: SKILL_KEYS.filter((k) => set.has(k)) };
}

/** Hakt eine Fertigkeit an (`on`) oder ab. Nur Latein-Lektionen; Abhaken einer nicht angehakten ist kein Fehler. */
export async function setLessonSkill(lessonId: string, skillKey: SkillKey, on: boolean): Promise<LessonSkillsResult> {
  const current = await lessonSkills(lessonId);
  if (current.status !== "ok") return current;
  if (on) await prisma.lessonSkill.upsert({ where: { lessonId_skillKey: { lessonId, skillKey } }, create: { lessonId, skillKey }, update: {} });
  else await prisma.lessonSkill.deleteMany({ where: { lessonId, skillKey } });
  return lessonSkills(lessonId);
}

const PARADIGMS: readonly string[] = [...VERB_PARADIGMS, ...NOUN_PARADIGMS];

/** Body von PUT /api/vocabs/[id]/lexeme (ALE-101): `{ paradigm, stem?, flags? }`. Ob es zum Wort passt, prüft `confirmLexeme`. */
export function parseLexemeConfirmation(body: unknown): { ok: true; value: LexemeConfirmation } | { ok: false; error: string } {
  if (typeof body !== "object" || body === null) return { ok: false, error: "body must be an object" };
  const b = body as Record<string, unknown>;
  if (typeof b.paradigm !== "string" || !PARADIGMS.includes(b.paradigm)) return { ok: false, error: `paradigm must be one of: ${PARADIGMS.join(", ")}` };
  if (b.stem !== undefined && (typeof b.stem !== "string" || b.stem.length > MAX_INPUT_LENGTH)) {
    return { ok: false, error: `stem must be a string (max ${MAX_INPUT_LENGTH})` };
  }
  const flags = b.flags ?? [];
  if (!Array.isArray(flags) || !flags.every((f) => (FLAGS as readonly unknown[]).includes(f)) || new Set(flags).size !== flags.length) {
    return { ok: false, error: `flags must be a list of distinct values from: ${FLAGS.join(", ")}` };
  }
  return { ok: true, value: { paradigm: b.paradigm as Paradigm, stem: b.stem as string | undefined, flags: flags as Flag[] } };
}

export interface LookupWord {
  vocabId: string;
  term: string;
  meanings: string[];
  /** Bezeichnung des Paradigmas, z. B. „a-Deklination“. */
  paradigm: string;
}

/**
 * Nachschlagen (ALE-101), Übersicht: Wörter der sichtbaren Latein-Lektionen, die geübt werden und mindestens eine freie
 * Form haben, dazu die Regeltexte aller freigeschalteten Fertigkeiten und die Mustertabellen (ALE-102).
 */
export function lookupOverview(entries: readonly TaskEntry[], unlocked: Unlocked): { words: LookupWord[]; rules: RuleView[]; patterns: PatternTable[] } {
  const words = entries
    .filter((e) => knownKeys(e.lexeme, unlocked).length > 0)
    .map((e) => ({ vocabId: e.word.vocabId, term: e.word.term, meanings: e.word.meanings, paradigm: PARADIGM_LABELS[e.lexeme.paradigm] }));
  const skills = LEITNER_SKILL_KEYS.filter((k) => leitnerSkillUnlocked(k, unlocked));
  return { words, rules: rulesFor(skills, unlocked), patterns: patternTables(unlocked) };
}

/**
 * Nachschlagen, ein Wort: Formentabelle nur mit freigeschalteten Merkmalen und die Regeln der Fertigkeiten, die das Wort
 * trifft. null, wenn das Wort nicht in der Übersicht steht (nicht sichtbar, nicht übbar oder Wortart gesperrt).
 */
export function lookupWord(entries: readonly TaskEntry[], unlocked: Unlocked, vocabId: string) {
  const entry = entries.find((e) => e.word.vocabId === vocabId);
  if (!entry) return null;
  const keys = knownKeys(entry.lexeme, unlocked);
  if (!keys.length) return null;
  const { lexeme, word } = entry;
  return {
    word: { ...word, paradigm: PARADIGM_LABELS[lexeme.paradigm] },
    table: formTable(lexeme, featuresFor(lexeme, unlocked)),
    rules: rulesFor(unlockedSkillsFor(lexeme, keys, unlocked), unlocked),
  };
}

export interface LessonExample extends LookupWord {
  table: TableRow[];
}

export interface LessonGrammar {
  lesson: { id: string; name: string; textbookName: string };
  /** no-skills: Lektion ohne Fertigkeit (Übergang, ALE-100); nothing-new: wiederholt nur frühere Grammatik. */
  reason: "no-skills" | "nothing-new" | null;
  skills: RuleView[];
  tables: PatternTable[];
  examples: LessonExample[];
  topics: Topic[];
}

const MAX_EXAMPLES = 3;

/** Bis zu drei Wörter mit neuen Formen, zuerst je Paradigma eines. */
function pickExamples(entries: readonly TaskEntry[], news: LessonNews, unlocked: Unlocked): LessonExample[] {
  const candidates = entries.filter((e) => {
    const added = news.rows.get(e.lexeme.paradigm);
    return !!added && validKeys(e.lexeme).some((k) => added.has(k) && featuresFor(e.lexeme, unlocked).has(k));
  });
  const firstOfParadigm = candidates.filter((e, i) => candidates.findIndex((c) => c.lexeme.paradigm === e.lexeme.paradigm) === i);
  const picked = [...new Set([...firstOfParadigm, ...candidates])].slice(0, MAX_EXAMPLES);
  return picked.map(({ lexeme, word }) => ({ ...word, paradigm: PARADIGM_LABELS[lexeme.paradigm], table: formTable(lexeme, featuresFor(lexeme, unlocked)) }));
}

/** Themen, die mindestens eine neue Zeile abfragen und für den Lernenden frei sind („Jetzt üben“). */
function practiceTopics(tables: readonly PatternTable[], unlocked: Unlocked): Topic[] {
  return availableTopics(unlocked).filter((t) => tables.some((table) => table.rows.some((r) => r.isNew && topicCovers(t, table.paradigm, r.key))));
}

/**
 * Grammatik einer Lektion (ALE-102): was sie neu einführt, mit Regeln, Mustertabellen, Beispielen aus ihren Wörtern
 * und passenden Themen. null, wenn der Benutzer die Lektion nicht sieht oder sie nicht Latein ist. Neu ist, was die
 * Lektionen bis X gegenüber denen davor freischalten (`lessonNews`) – „davor“ nur im selben Buch, sonst wäre die erste
 * Lektion eines zweiten Buches „nichts Neues“. Gezeigt wird nur, was für den Benutzer frei ist.
 */
export async function lessonGrammar(learner: Learner, lessonId: string): Promise<LessonGrammar | null> {
  const lessons = await loadLatinLessons(learner);
  const index = lessons.findIndex((l) => l.id === lessonId);
  if (index < 0) return null;
  const { id, name, textbookName } = lessons[index];
  const empty = { lesson: { id, name, textbookName }, skills: [], tables: [], examples: [], topics: [] };
  const withSkills = (l: LatinLesson) => l.skills.some(isSkillKey);
  if (!withSkills(lessons[index])) return { ...empty, reason: "no-skills" };

  const unlocked = unlockedFrom(lessons);
  const earlier = lessons.slice(0, index).filter((l) => l.textbookId === lessons[index].textbookId && withSkills(l));
  const news = lessonNews(earlier, lessons[index]);
  const skills = rulesFor(news.skills, unlocked);
  const tables = lessonPatternTables(news, unlocked);
  if (!skills.length && !tables.length) return { ...empty, reason: "nothing-new" };
  const examples = pickExamples(await entriesWhere({ lessonId }), news, unlocked);
  return { ...empty, reason: null, skills, tables, examples, topics: practiceTopics(tables, unlocked) };
}
