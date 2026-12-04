import { prisma } from "@/lib/prisma";
import { progressState } from "@/lib/learner";
import { berlinDayNumber, dueDayNumber, isDue } from "@/lib/leitner";
import { boxHistory, computeStreak, dailyActivity, dayKey, rangeStart, tally } from "@/lib/stats";
import { LEITNER_SKILL_KEYS, isLeitnerSkillKey, skillLabel, type LeitnerSkillKey } from "@/lib/latin/skills";
import { GRAMMAR_MODES, type GrammarMode } from "@/lib/latin/progress";
import { LEITNER_BOXES, type Language } from "@/lib/types";
import type { Prisma } from "@/prisma/generated/prisma/client/client";

export interface StatsQuery {
  userId: string;
  /** Welche Lektionen zählen: für Lernende die sichtbaren, für die Admin-Ansicht alle. */
  lessonWhere: Prisma.LessonWhereInput;
  language: Language;
  days: number;
  lessonId: string | null;
}

/**
 * Statistik eines Benutzers je Sprache, optional je Lektion (ALE-81, pro Benutzer seit ALE-91). `days` begrenzt
 * den Verlauf und die Werte "im Zeitraum"; `totals` und die Lektionstabelle gelten für die gesamte Historie.
 * `lessons` enthält alle Lektionen aus `lessonWhere`. Fächer kommen aus dem Lernstand des Benutzers (fehlend = Fach 1).
 * Die Lernserie zählt sprachübergreifend alle Antworten des Benutzers (auch im Formentrainer), bewusst auch aus inzwischen gesperrten
 * Lektionen: Sie zeigt keine Daten einer Lektion, und ein Entzug der Freigabe soll die Serie nicht abbrechen.
 * Gibt null zurück, wenn `lessonId` nicht unter den Lektionen ist.
 */
export async function loadStats({ userId, lessonWhere, language, days, lessonId }: StatsQuery, now = new Date()) {
  const visible = { ...lessonWhere, textbook: { language } };
  const [lessons, vocabs, attempts, allDates, skills] = await Promise.all([
    prisma.lesson.findMany({
      where: visible,
      orderBy: [{ textbook: { name: "asc" } }, { position: "asc" }, { createdAt: "asc" }],
      include: { textbook: { select: { name: true } }, _count: { select: { vocabs: true } } },
    }),
    prisma.vocab.findMany({
      where: { lesson: visible },
      select: { id: true, lessonId: true, createdAt: true, progress: { where: { userId }, select: { box: true, lastAskedAt: true } } },
    }),
    prisma.attempt.findMany({
      where: { userId, vocab: { lesson: visible } },
      select: { vocabId: true, mode: true, correct: true, box: true, createdAt: true },
    }),
    practiceDates(userId),
    language === "latein" ? skillOverview(userId, now) : Promise.resolve([]),
  ]);
  if (lessonId && !lessons.some((l) => l.id === lessonId)) return null;

  const withBox = vocabs.map((v) => ({ id: v.id, lessonId: v.lessonId, createdAt: v.createdAt, box: progressState(v.progress).box }));
  const lessonOf = new Map(withBox.map((v) => [v.id, v.lessonId]));
  const scopedVocabs = lessonId ? withBox.filter((v) => v.lessonId === lessonId) : withBox;
  const scopedAttempts = lessonId ? attempts.filter((a) => lessonOf.get(a.vocabId) === lessonId) : attempts;
  const start = rangeStart(days, now);

  const perLesson = new Map(lessons.map((l) => [l.id, { boxes: Array.from({ length: LEITNER_BOXES }, () => 0), attempts: 0, correct: 0 }]));
  for (const v of withBox) {
    const entry = perLesson.get(v.lessonId);
    if (entry) entry.boxes[Math.min(Math.max(v.box, 1), LEITNER_BOXES) - 1]++;
  }
  for (const a of attempts) {
    const entry = perLesson.get(lessonOf.get(a.vocabId) ?? "");
    if (!entry) continue;
    entry.attempts++;
    if (a.correct) entry.correct++;
  }

  const activity = dailyActivity(scopedAttempts, days, now);
  const boxes = boxHistory(scopedVocabs, scopedAttempts, days, now);

  return {
    streak: computeStreak(allDates, now),
    totals: tally(scopedAttempts),
    recent: tally(scopedAttempts.filter((a) => berlinDayNumber(a.createdAt) >= start)),
    days: activity.map((d, i) => ({ ...d, boxes: boxes[i] })),
    lessons: lessons.map((l) => ({ id: l.id, name: l.name, textbookName: l.textbook.name, count: l._count.vocabs, ...perLesson.get(l.id)! })),
    skills,
  };
}

export interface SkillRow {
  skillKey: LeitnerSkillKey;
  label: string;
  mode: GrammarMode;
  box: number;
  correct: number;
  wrong: number;
  due: boolean;
  /** Berliner Kalendertag "YYYY-MM-DD", ab dem die Einheit fällig ist (bei `due` heute). */
  dueDay: string;
}

/**
 * Fertigkeiten-Übersicht (ALE-104): Lernstand pro Fertigkeit × Modus des Benutzers, in Katalog-Reihenfolge, erkennen vor
 * bilden. Unabhängig von Lektion und Zeitraum (der Lernstand pro Fertigkeit gehört zu keiner Lektion), wie die Lernserie
 * auch aus inzwischen gesperrten Lektionen. Unbekannte Schlüssel fallen weg.
 */
export async function skillOverview(userId: string, now = new Date()): Promise<SkillRow[]> {
  const rows = await prisma.grammarProgress.findMany({ where: { userId } });
  const order = (r: { skillKey: string; mode: string }) => LEITNER_SKILL_KEYS.indexOf(r.skillKey as LeitnerSkillKey) * 2 + GRAMMAR_MODES.indexOf(r.mode as GrammarMode);
  return rows
    .filter((r) => isLeitnerSkillKey(r.skillKey) && (GRAMMAR_MODES as readonly string[]).includes(r.mode))
    .sort((a, b) => order(a) - order(b))
    .map((r) => {
      const due = isDue(r, now);
      return {
        skillKey: r.skillKey as LeitnerSkillKey,
        label: skillLabel(r.skillKey as LeitnerSkillKey),
        mode: r.mode as GrammarMode,
        box: r.box,
        correct: r.correctCount,
        wrong: r.wrongCount,
        due,
        dueDay: dayKey(due ? berlinDayNumber(now) : dueDayNumber(r, now)),
      };
    });
}

/**
 * Zeitpunkte aller Antworten eines Benutzers für die Lernserie: Vokabeln und Formentrainer (ALE-99), sprachübergreifend
 * und auch aus inzwischen gesperrten Lektionen.
 */
export async function practiceDates(userId: string): Promise<Date[]> {
  const [vocab, grammar] = await Promise.all([
    prisma.attempt.findMany({ where: { userId }, select: { createdAt: true } }),
    prisma.grammarAttempt.findMany({ where: { userId }, select: { createdAt: true } }),
  ]);
  return [...vocab, ...grammar].map((a) => a.createdAt);
}

/** Prüft `days` (7–365, Standard 30). */
export function parseDays(value: string | null): number | null {
  const days = value === null ? 30 : Number(value);
  return Number.isInteger(days) && days >= 7 && days <= 365 ? days : null;
}
