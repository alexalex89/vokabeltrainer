import { LANGUAGES, isLanguage, type Language } from "@/lib/types";

/** Fächer aus einer Anfrage (ALE-97): Array bekannter Sprachen, sonst null (ungültig). Ohne Doppelte, feste Reihenfolge. */
export function parseLanguageList(value: unknown): Language[] | null {
  if (!Array.isArray(value) || !value.every(isLanguage)) return null;
  const set = new Set<string>(value);
  return LANGUAGES.filter((l) => set.has(l));
}

export const INVALID_LANGUAGES = `languages must be an array of: ${LANGUAGES.join(", ")}`;

/** Prisma "Unique constraint failed". */
export function isUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

export const DUPLICATE_CLASS = "Eine Klasse mit diesem Namen gibt es schon.";
