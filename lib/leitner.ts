import { LEITNER_BOXES, type Mode } from "@/lib/types";

/** Fälligkeit in Kalendertagen je Fach (Index 0 = Fach 1). */
export const BOX_INTERVAL_DAYS = [0, 1, 3, 7, 14] as const;
export const SESSION_LIMIT = 20;
export const ERROR_WINDOW_DAYS = 30;
/** Kalendertage werden immer in dieser Zone gezählt, unabhängig von der Prozess-TZ (Container: UTC). */
export const APP_TIME_ZONE = "Europe/Berlin";

const DAY_MS = 24 * 60 * 60 * 1000;

const dayFormatter = new Intl.DateTimeFormat("en-CA", {
  timeZone: APP_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});

export function berlinDayNumber(date: Date): number {
  const parts = dayFormatter.formatToParts(date);
  const get = (type: string) => Number(parts.find((p) => p.type === type)?.value);
  return Math.round(Date.UTC(get("year"), get("month") - 1, get("day")) / DAY_MS);
}

export function nextBox(box: number, correct: boolean): number {
  return correct ? Math.min(box + 1, LEITNER_BOXES) : 1;
}

export interface LeitnerState {
  box: number;
  lastAskedAt: Date | null;
}

export function isDue(v: LeitnerState, now: Date): boolean {
  if (!v.lastAskedAt || v.box <= 1) return true;
  const interval = BOX_INTERVAL_DAYS[Math.min(v.box, LEITNER_BOXES) - 1];
  return berlinDayNumber(now) - berlinDayNumber(v.lastAskedAt) >= interval;
}

/** Berliner Tagesnummer, ab der eine Einheit fällig ist (wie `isDue`): nie gefragt oder Fach 1 → `now`. */
export function dueDayNumber(v: LeitnerState, now: Date): number {
  if (!v.lastAskedAt || v.box <= 1) return berlinDayNumber(now);
  return berlinDayNumber(v.lastAskedAt) + BOX_INTERVAL_DAYS[Math.min(v.box, LEITNER_BOXES) - 1];
}

export interface SessionCard extends LeitnerState {
  id: string;
  lessonId: string;
}

/**
 * leitner: fällige Karten, niedrige Fächer zuerst, dann am längsten nicht abgefragt; begrenzt.
 * test: alle übergebenen Karten (eine Lektion) in gegebener Reihenfolge, ohne Limit.
 * errors: wird über rankErrors bestimmt (siehe dort).
 */
export function pickSession<T extends SessionCard>(
  mode: Exclude<Mode, "errors">,
  cards: T[],
  now: Date,
  opts: { lessonId?: string | null } = {},
): T[] {
  if (mode === "test") return cards;
  return cards
    .filter((c) => !opts.lessonId || c.lessonId === opts.lessonId)
    .filter((c) => isDue(c, now))
    .sort((a, b) => {
      if (a.box !== b.box) return a.box - b.box;
      const ta = a.lastAskedAt ? a.lastAskedAt.getTime() : -Infinity;
      const tb = b.lastAskedAt ? b.lastAskedAt.getTime() : -Infinity;
      return ta - tb;
    })
    .slice(0, SESSION_LIMIT);
}

export interface AttemptLike {
  vocabId: string;
  correct: boolean;
  createdAt: Date;
}

/**
 * Fehlerliste: falsche Antworten der letzten 30 Tage je Vokabel, absteigend.
 * Vokabeln, deren letzte zwei Antworten richtig waren, gelten als gelernt und fallen heraus.
 */
export function rankErrors(attempts: AttemptLike[], now: Date, limit = SESSION_LIMIT): string[] {
  const since = now.getTime() - ERROR_WINDOW_DAYS * DAY_MS;
  const byVocab = new Map<string, AttemptLike[]>();
  for (const a of attempts) {
    if (a.createdAt.getTime() < since) continue;
    const list = byVocab.get(a.vocabId) ?? [];
    list.push(a);
    byVocab.set(a.vocabId, list);
  }

  const ranked: { id: string; wrong: number; lastWrong: number }[] = [];
  for (const [id, list] of byVocab) {
    list.sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const wrong = list.filter((a) => !a.correct);
    if (wrong.length === 0) continue;
    const lastTwo = list.slice(-2);
    if (lastTwo.length === 2 && lastTwo.every((a) => a.correct)) continue;
    ranked.push({ id, wrong: wrong.length, lastWrong: wrong[wrong.length - 1].createdAt.getTime() });
  }

  return ranked
    .sort((a, b) => b.wrong - a.wrong || b.lastWrong - a.lastWrong)
    .slice(0, limit)
    .map((r) => r.id);
}
