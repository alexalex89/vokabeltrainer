import { berlinDayNumber, isDue, nextBox } from "@/lib/leitner";
import type { LeitnerSkillKey } from "@/lib/latin/skills";
import type { TaskType } from "@/lib/latin/tasks";
import type { Prisma } from "@/prisma/generated/prisma/client/client";

/**
 * Lernstand pro Fertigkeit und Modus (ALE-101, Tabelle GrammarProgress). Leitner wie bei den Vokabeln (gleiche Fächer
 * und Abstände, `lib/leitner.ts`), aber die Einheit ist Fertigkeit × Modus, nicht die einzelne Aufgabe.
 */

export const GRAMMAR_MODES = ["erkennen", "bilden"] as const;
export type GrammarMode = (typeof GRAMMAR_MODES)[number];

/** Bestimmen, Einordnen und Form → Lernform (ALE-104) üben das Erkennen, Bilden und Formenkette das Bilden. */
export function modeOf(taskType: TaskType): GrammarMode {
  return taskType === "build" || taskType === "chain" ? "bilden" : "erkennen";
}

export interface GrammarProgressState {
  box: number;
  correctCount: number;
  wrongCount: number;
  /** Letzte Fach-Bewertung; null = nie bewertet (fällig). */
  lastAskedAt: Date | null;
  /** Letzte falsche Antwort ("schwach", siehe lib/latin/due.ts). */
  lastWrongAt: Date | null;
}

/** Ohne Zeile: Fach 1, nie gefragt. */
export const NEW_PROGRESS: GrammarProgressState = { box: 1, correctCount: 0, wrongCount: 0, lastAskedAt: null, lastWrongAt: null };

/**
 * Fachregel. Höchstens ein Fachwechsel pro Berliner Kalendertag, gezählt gegenüber dem Fach zu Tagesbeginn:
 * - falsch → immer Fach 1 (auch nach einem Aufstieg am selben Tag: Tagesbeginn → 1 bleibt ein Wechsel);
 * - richtig, aber heute schon bewertet → Fach bleibt (kein zweiter Aufstieg, kein Wiederaufstieg nach einem Absturz);
 * - richtig und fällig → ein Fach höher (Fach 5 bleibt, der Zeitpunkt wird erneuert);
 * - richtig, nicht fällig (z. B. über die Themenwahl geübt) → nur der Zähler.
 */
export function nextGrammarState(s: GrammarProgressState, correct: boolean, now: Date): GrammarProgressState {
  if (!correct) {
    return { ...s, box: 1, wrongCount: s.wrongCount + 1, lastAskedAt: now, lastWrongAt: now };
  }
  const counted = { ...s, correctCount: s.correctCount + 1 };
  const evaluatedToday = s.lastAskedAt !== null && berlinDayNumber(s.lastAskedAt) === berlinDayNumber(now);
  if (evaluatedToday || !isDue(s, now)) return counted;
  return { ...counted, box: nextBox(s.box, true), lastAskedAt: now };
}

/**
 * Schreibt den Lernstand der getroffenen Fertigkeiten im Modus der Aufgabe. Läuft in der Transaktion des Aufrufers
 * (zusammen mit GrammarAttempt); liest und schreibt nur über `tx`.
 */
export async function recordGrammarProgress(
  tx: Prisma.TransactionClient,
  input: { userId: string; skills: readonly LeitnerSkillKey[]; mode: GrammarMode; correct: boolean; now: Date },
): Promise<void> {
  const { userId, skills, mode, correct, now } = input;
  if (!skills.length) return;
  const rows = await tx.grammarProgress.findMany({ where: { userId, mode, skillKey: { in: [...skills] } } });
  const byKey = new Map(rows.map((r) => [r.skillKey, r]));
  for (const skillKey of skills) {
    const next = nextGrammarState(byKey.get(skillKey) ?? NEW_PROGRESS, correct, now);
    await tx.grammarProgress.upsert({
      where: { userId_skillKey_mode: { userId, skillKey, mode } },
      create: { userId, skillKey, mode, ...next },
      update: next,
    });
  }
}
