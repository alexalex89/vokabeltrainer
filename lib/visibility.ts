import { LANGUAGES, isLanguage, type Language } from "@/lib/types";

/**
 * Sichtbarkeit von Lektionen (ALE-97), als reine Funktion für die Benutzerverwaltung. Beim Lernen filtert
 * `visibleLessonWhere` (lib/learner.ts) dieselbe Regel in der Datenbank; ein DB-Test hält beide gleich.
 *
 * - Admins sehen alles.
 * - Überschreibung pro Benutzer (LessonRelease): erzwungen frei bzw. erzwungen gesperrt geht immer vor.
 * - Ohne Klasse: "für alle frei" (Verhalten vor ALE-97).
 * - Mit Klasse: "für alle frei" oder für die eigene Klasse frei, und das Fach ist in der Klasse aktiv.
 */
export interface VisibilityContext {
  isAdmin: boolean;
  classId: string | null;
  /** Aktive Fächer der Klasse; null = keine Klasse. */
  classLanguages: Language[] | null;
}

export interface LessonFacts {
  language: string;
  releasedToAll: boolean;
  /** Klassen, für die die Lektion frei ist. */
  classIds: readonly string[];
  /** Überschreibung für diesen Benutzer: true = erzwungen frei, false = erzwungen gesperrt, null = wie Klasse. */
  override: boolean | null;
}

/** Freigabe ohne Überschreibung ("wie Klasse"). */
export function defaultVisible(lesson: Omit<LessonFacts, "override">, ctx: VisibilityContext): boolean {
  if (ctx.classId === null || ctx.classLanguages === null) return lesson.releasedToAll;
  if (!(ctx.classLanguages as readonly string[]).includes(lesson.language)) return false;
  return lesson.releasedToAll || lesson.classIds.includes(ctx.classId);
}

export function isLessonVisible(lesson: LessonFacts, ctx: VisibilityContext): boolean {
  if (ctx.isAdmin) return true;
  if (lesson.override !== null) return lesson.override;
  return defaultVisible(lesson, ctx);
}

/**
 * Fächer, die ein Lernender sieht: Admins und Benutzer ohne Klasse alle, sonst die Fächer der Klasse plus die
 * Fächer einzeln erzwungen freier Lektionen (sonst wäre so eine Lektion in einem fremden Fach unerreichbar).
 */
export function learnerLanguages(ctx: VisibilityContext, grantedLanguages: readonly string[]): Language[] {
  if (ctx.isAdmin || ctx.classLanguages === null) return [...LANGUAGES];
  const set = new Set<string>([...ctx.classLanguages, ...grantedLanguages]);
  return LANGUAGES.filter((l) => set.has(l));
}

/** Fächer aus dem Json-Feld einer Klasse: nur bekannte, ohne Doppelte, in fester Reihenfolge. */
export function parseLanguages(value: unknown): Language[] {
  if (!Array.isArray(value)) return [];
  const set = new Set(value.filter(isLanguage));
  return LANGUAGES.filter((l) => set.has(l));
}
