import { GENERA, GENUS_WORDS, WORD_TYPES, type Genus, type VocabDraft, type WordType } from "@/lib/types";

export type ParseResult = { ok: true; value: VocabDraft } | { ok: false; error: string };

function optString(v: unknown): string | null {
  if (v === null || v === undefined) return null;
  const s = String(v).trim();
  return s ? s : null;
}

/** Trennt an Komma/Semikolon außerhalb von Klammern: "sich freuen (über, an), froh sein" → 2 Bedeutungen. */
function splitOutsideParens(s: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (const ch of s) {
    if (ch === "(" || ch === "[") depth++;
    else if ((ch === ")" || ch === "]") && depth > 0) depth--;
    if ((ch === "," || ch === ";") && depth === 0) {
      parts.push(current);
      current = "";
    } else current += ch;
  }
  parts.push(current);
  return parts;
}

export function splitMeanings(v: unknown): string[] {
  const list = Array.isArray(v) ? v.map((x) => String(x ?? "")) : typeof v === "string" ? splitOutsideParens(v) : [];
  return list.map((s) => s.trim()).filter(Boolean);
}

const WORD_TYPE_ALIASES: Record<string, WordType> = {
  verb: "verb",
  noun: "noun",
  substantiv: "noun",
  nomen: "noun",
  other: "other",
  sonstige: "other",
  sonstiges: "other",
};

export function parseWordType(v: unknown): WordType | undefined {
  const s = optString(v)?.toLowerCase();
  if (!s) return "other";
  return WORD_TYPE_ALIASES[s];
}

export function parseGenus(v: unknown): Genus | null | undefined {
  const s = optString(v)?.toLowerCase().replace(/\./g, "");
  if (!s) return null;
  return GENERA.find((g) => GENUS_WORDS[g].includes(s));
}

export function parseBool(v: unknown): boolean {
  if (typeof v === "boolean") return v;
  const s = optString(v)?.toLowerCase();
  return s === "ja" || s === "true" || s === "1" || s === "x" || s === "yes";
}

/** Validiert und normalisiert eine Vokabel aus Import, Admin-Formular oder API. */
export function parseVocabDraft(raw: unknown): ParseResult {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return { ok: false, error: "Ungültiger Eintrag" };
  const r = raw as Record<string, unknown>;

  const term = optString(r.term);
  if (!term) return { ok: false, error: "Begriff fehlt" };

  const meanings = splitMeanings(r.meanings);
  if (meanings.length === 0) return { ok: false, error: `Bedeutung fehlt bei „${term}“` };

  const wordType = parseWordType(r.wordType);
  if (!wordType) return { ok: false, error: `Unbekannte Wortart bei „${term}“ (erlaubt: ${WORD_TYPES.join(", ")})` };

  const genus = parseGenus(r.genus);
  if (genus === undefined) return { ok: false, error: `Unbekanntes Genus bei „${term}“ (erlaubt: m, f, n)` };

  return {
    ok: true,
    value: {
      term,
      meanings,
      wordType,
      stemForms: optString(r.stemForms),
      genitive: optString(r.genitive),
      genus,
      irregular: parseBool(r.irregular),
      simplePast: optString(r.simplePast),
      pastParticiple: optString(r.pastParticiple),
      example: optString(r.example),
    },
  };
}

/** Prisma-Datensatz → Draft (meanings ist in der DB ein Json-Feld). */
export function toDraft(v: {
  term: string;
  meanings: unknown;
  wordType: string;
  stemForms: string | null;
  genitive: string | null;
  genus: string | null;
  irregular: boolean;
  simplePast: string | null;
  pastParticiple: string | null;
  example: string | null;
}): VocabDraft {
  return {
    term: v.term,
    meanings: splitMeanings(v.meanings),
    wordType: (parseWordType(v.wordType) ?? "other") as WordType,
    stemForms: v.stemForms,
    genitive: v.genitive,
    genus: (parseGenus(v.genus) ?? null) as Genus | null,
    irregular: v.irregular,
    simplePast: v.simplePast,
    pastParticiple: v.pastParticiple,
    example: v.example,
  };
}
