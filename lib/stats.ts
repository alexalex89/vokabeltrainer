import { APP_TIME_ZONE, berlinDayNumber, nextBox } from "@/lib/leitner";
import { LEITNER_BOXES } from "@/lib/types";

/**
 * Statistik und Lernserie. Alle Tagesgrenzen sind Kalendertage in Europe/Berlin (berlinDayNumber),
 * unabhängig von der Prozess-Zeitzone.
 */

const DAY_MS = 24 * 60 * 60 * 1000;

export interface StatAttempt {
  vocabId: string;
  mode: string;
  correct: boolean;
  /** Fach nach der Antwort; null bei Antworten, die vor dieser Spalte geschrieben wurden. */
  box: number | null;
  createdAt: Date;
}

export interface StatVocab {
  id: string;
  box: number;
  createdAt: Date;
}

export interface Streak {
  current: number;
  longest: number;
  practicedToday: boolean;
}

export interface Tally {
  attempts: number;
  correct: number;
}

export interface DayActivity extends Tally {
  day: string;
  /** Anzahl verschiedener geübter Vokabeln. */
  vocabs: number;
}

/** Berlin-Tagesnummer → "YYYY-MM-DD" (die Nummer steht für UTC-Mitternacht dieses Kalendertags). */
export function dayKey(dayNumber: number): string {
  return new Date(dayNumber * DAY_MS).toISOString().slice(0, 10);
}

/** "YYYY-MM-DD" → "DD.MM." ohne Date-Parsing, damit die Client-Zeitzone keinen Tag verschiebt. */
export function formatDay(key: string): string {
  const [, month, day] = key.split("-");
  return `${day}.${month}.`;
}

const berlinDate = new Intl.DateTimeFormat("de-DE", { timeZone: APP_TIME_ZONE, day: "2-digit", month: "2-digit", year: "numeric" });

/** Zeitpunkt (ISO) → Berliner Kalenderdatum "TT.MM.JJJJ", unabhängig von der Zeitzone des Geräts. */
export function formatBerlinDate(iso: string): string {
  return berlinDate.format(new Date(iso));
}

function clampBox(box: number): number {
  return Math.min(Math.max(Math.round(box), 1), LEITNER_BOXES);
}

/** Aufeinanderfolgende Tage mit mindestens einer Antwort. Ohne Übung heute zählt die Serie bis gestern. */
export function computeStreak(dates: Date[], now: Date): Streak {
  const days = new Set(dates.map(berlinDayNumber));
  const today = berlinDayNumber(now);
  const practicedToday = days.has(today);

  let current = 0;
  for (let d = practicedToday ? today : today - 1; days.has(d); d--) current++;

  let longest = 0;
  let run = 0;
  let prev = Number.NaN;
  for (const d of [...days].sort((a, b) => a - b)) {
    run = d === prev + 1 ? run + 1 : 1;
    longest = Math.max(longest, run);
    prev = d;
  }

  return { current, longest, practicedToday };
}

export function tally(attempts: { correct: boolean }[]): Tally {
  return { attempts: attempts.length, correct: attempts.filter((a) => a.correct).length };
}

/** Erster Tag (Berlin-Tagesnummer) eines Zeitraums von `days` Tagen, der heute endet. */
export function rangeStart(days: number, now: Date): number {
  return berlinDayNumber(now) - days + 1;
}

/** Je Tag des Zeitraums (ältester zuerst, letzter = heute): Antworten, richtige, verschiedene Vokabeln. */
export function dailyActivity(attempts: StatAttempt[], days: number, now: Date): DayActivity[] {
  const start = rangeStart(days, now);
  const buckets = Array.from({ length: days }, () => ({ attempts: 0, correct: 0, vocabs: new Set<string>() }));
  for (const a of attempts) {
    const i = berlinDayNumber(a.createdAt) - start;
    if (i < 0 || i >= days) continue;
    buckets[i].attempts++;
    if (a.correct) buckets[i].correct++;
    buckets[i].vocabs.add(a.vocabId);
  }
  return buckets.map((b, i) => ({ day: dayKey(start + i), attempts: b.attempts, correct: b.correct, vocabs: b.vocabs.size }));
}

/**
 * Verteilung auf die Fächer am Ende jedes Tages im Zeitraum (gleiche Reihenfolge wie dailyActivity).
 * Rekonstruktion je Vokabel: Start in Fach 1; eine Antwort mit gespeichertem Fach setzt dieses,
 * ohne gespeichertes Fach verschiebt nur der Leitner-Modus über nextBox. Heute gilt das echte Fach.
 * Eine Vokabel zählt ab dem Tag, an dem sie angelegt wurde.
 */
export function boxHistory(vocabs: StatVocab[], attempts: StatAttempt[], days: number, now: Date): number[][] {
  const start = rangeStart(days, now);
  const today = berlinDayNumber(now);
  const history = Array.from({ length: days }, () => Array.from({ length: LEITNER_BOXES }, () => 0));

  const byVocab = new Map<string, StatAttempt[]>();
  for (const a of attempts) {
    const list = byVocab.get(a.vocabId) ?? [];
    list.push(a);
    byVocab.set(a.vocabId, list);
  }

  for (const v of vocabs) {
    const list = (byVocab.get(v.id) ?? []).sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime());
    const created = berlinDayNumber(v.createdAt);
    let box = 1;
    let next = 0;
    for (let d = start; d <= today; d++) {
      while (next < list.length && berlinDayNumber(list[next].createdAt) <= d) {
        const a = list[next++];
        if (a.box != null) box = clampBox(a.box);
        else if (a.mode === "leitner") box = nextBox(box, a.correct);
      }
      if (d < created) continue;
      history[d - start][(d === today ? clampBox(v.box) : box) - 1]++;
    }
  }

  return history;
}
