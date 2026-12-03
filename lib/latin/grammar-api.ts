import { prisma } from "@/lib/prisma";
import { visibleLessonWhere, type Learner } from "@/lib/learner";
import { syncLexemes, toLexeme } from "@/lib/latin/lexemes";
import { isNounKey, isVerbKey, isVerbParadigm, type FeatureKey, type Lexeme } from "@/lib/latin/forms";
import { isFeatureKey, isTaskType, isTopicAvailable, isTopicSkill, skillFits, topicOfSkill, validKeys, type TaskEntry, type TaskType, type TopicSkill } from "@/lib/latin/tasks";
import { SKILL_KEYS, featuresFor, unlockedFrom, type SkillKey, type Unlocked } from "@/lib/latin/skills";
import { splitMeanings } from "@/lib/vocab-input";

/** Datenzugriff und Eingabeprüfung für /api/grammar/* (ALE-99); die Route-Dateien exportieren nur Handler. */

const VOCAB_SELECT = { id: true, term: true, meanings: true, stemForms: true, genitive: true, genus: true, wordType: true } as const;

/** Latein-Lektionen, die der Benutzer sieht. */
function latinLessons(learner: Learner) {
  return { ...visibleLessonWhere(learner), textbook: { language: "latein" } };
}

/** Übbare Wörter (Status ok) aus den sichtbaren Latein-Lektionen. */
export async function loadEntries(learner: Learner): Promise<TaskEntry[]> {
  const vocabs = await prisma.vocab.findMany({
    where: { lesson: latinLessons(learner), wordType: { in: ["verb", "noun"] } },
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
  const lessons = await prisma.lesson.findMany({ where: latinLessons(learner), select: { skills: { select: { skillKey: true } } } });
  return unlockedFrom(lessons.map((l) => ({ skills: l.skills.map((s) => s.skillKey) })));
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
}

/** Admin-Liste einer Latein-Lektion (nur lesen): übersprungene Wörter mit Grund; sonstige Wörter nur als Anzahl. */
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
    else skipped.push({ id: v.id, term: v.term, status: s?.status === "excluded" ? "excluded" : "unsure", reason: s?.reason ?? "" });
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
