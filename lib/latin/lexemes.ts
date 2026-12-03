import { prisma } from "@/lib/prisma";
import { classifyLatin, fingerprint, parseHeadword, suggestStem, type LatinVocab } from "@/lib/latin/classify";
import { FLAGS, NOUN_PARADIGMS, VERB_PARADIGMS, isNounParadigm, isVerbParadigm, plain, type Flag, type Lexeme, type Paradigm } from "@/lib/latin/forms";

/**
 * Gespeicherte Klassifikation (Tabelle LatinLexeme, ALE-99). Wird beim Lesen nachgezogen: fehlt die Zeile oder hat
 * sich der Fingerabdruck geändert, wird neu klassifiziert (Quelle "auto"). Eine vom Admin bestätigte Zeile (Quelle
 * "admin", `confirmLexeme`, ALE-101) gilt nach einer Änderung wieder als unsicher.
 */

export interface LexemeVocab extends LatinVocab {
  id: string;
}

export interface LexemeState {
  status: string;
  reason: string | null;
  paradigm: string | null;
  stem: string | null;
  flags: unknown;
}

export const ADMIN_CHANGED_REASON = "Nach der Bestätigung geändert";

function isUniqueError(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "P2002";
}

/** Klassifikation zu jeder Vokabel; schreibt nur fehlende oder veraltete Zeilen. */
export async function syncLexemes(vocabs: readonly LexemeVocab[]): Promise<Map<string, LexemeState>> {
  const result = new Map<string, LexemeState>();
  if (!vocabs.length) return result;
  const rows = await prisma.latinLexeme.findMany({ where: { vocabId: { in: vocabs.map((v) => v.id) } } });
  const byId = new Map(rows.map((r) => [r.vocabId, r]));

  for (const v of vocabs) {
    const fp = fingerprint(v);
    const row = byId.get(v.id);
    if (row && row.fingerprint === fp) {
      result.set(v.id, row);
      continue;
    }
    let state: LexemeState;
    if (row?.source === "admin") {
      state = { status: "unsure", reason: ADMIN_CHANGED_REASON, paradigm: row.paradigm, stem: row.stem, flags: row.flags };
    } else {
      const c = classifyLatin(v);
      state =
        c.status === "ok"
          ? { status: "ok", reason: null, paradigm: c.paradigm, stem: c.stem, flags: c.flags }
          : { status: c.status, reason: c.reason, paradigm: null, stem: null, flags: [] };
    }
    const data = { ...state, flags: state.flags as Flag[], fingerprint: fp };
    try {
      await prisma.latinLexeme.upsert({ where: { vocabId: v.id }, create: { vocabId: v.id, ...data }, update: data });
    } catch (error) {
      // Paralleler Aufruf hat dieselbe (deterministische) Klassifikation gerade angelegt
      if (!isUniqueError(error)) throw error;
    }
    result.set(v.id, state);
  }
  return result;
}

const PARADIGMS: readonly string[] = [...VERB_PARADIGMS, ...NOUN_PARADIGMS];

/** Lexem für Generator und Bewertung; null, wenn das Wort nicht in Übungen gehört. */
export function toLexeme(vocab: { id: string; term: string }, state: LexemeState | undefined): Lexeme | null {
  if (!state || state.status !== "ok" || !state.paradigm || !PARADIGMS.includes(state.paradigm)) return null;
  const flags = Array.isArray(state.flags) ? state.flags.filter((f): f is Flag => (FLAGS as readonly string[]).includes(f)) : [];
  return { vocabId: vocab.id, paradigm: state.paradigm as Paradigm, stem: state.stem ?? "", flags, lemma: plain(parseHeadword(vocab.term).lemma) };
}

export interface LexemeConfirmation {
  paradigm: Paradigm;
  /** Fehlt er, gilt der Vorschlag aus Kopfwort bzw. Genitiv (`suggestStem`). */
  stem?: string;
  flags: Flag[];
}

export type ConfirmResult =
  | { status: "ok"; lexeme: LexemeState }
  | { status: "no-vocab" }
  | { status: "not-latin" }
  | { status: "not-unsure"; current: string }
  | { status: "invalid"; error: string };

const STEM_PATTERN = /^\p{L}*$/u;

/**
 * Bestätigt ein unsicheres Wort mit Paradigma, Stamm und Flags (ALE-101, Admin): Quelle "admin", Status ok, Fingerabdruck
 * der aktuellen Felder. Ändert sich die Vokabel danach, setzt `syncLexemes` sie wieder auf unsicher. Der Status wird
 * vorher frisch ermittelt, weil sich die Vokabel seit dem Laden der Admin-Liste geändert haben kann.
 */
export async function confirmLexeme(vocabId: string, input: LexemeConfirmation): Promise<ConfirmResult> {
  const vocab = await prisma.vocab.findUnique({
    where: { id: vocabId },
    select: { id: true, term: true, stemForms: true, genitive: true, genus: true, wordType: true, lesson: { select: { textbook: { select: { language: true } } } } },
  });
  if (!vocab) return { status: "no-vocab" };
  if (vocab.lesson.textbook.language !== "latein") return { status: "not-latin" };

  const { paradigm, flags } = input;
  if (vocab.wordType === "verb" ? !isVerbParadigm(paradigm) : vocab.wordType === "noun" ? !isNounParadigm(paradigm) : true) {
    return { status: "invalid", error: "Das Paradigma passt nicht zur Wortart." };
  }
  if (flags.length && !isNounParadigm(paradigm)) return { status: "invalid", error: "Neutrum und nur Plural gibt es nur bei Substantiven." };
  if (flags.includes("neuter") && paradigm === "decl-a") return { status: "invalid", error: "Die a-Deklination hat keine Neutra." };

  let stem = paradigm === "posse" ? "" : input.stem !== undefined ? plain(input.stem) : suggestStem(vocab, paradigm, flags);
  if (stem === null) return { status: "invalid", error: "Bitte den Stamm angeben." };
  if (!STEM_PATTERN.test(stem)) return { status: "invalid", error: "Der Stamm darf nur Buchstaben enthalten." };
  if (!stem && paradigm !== "esse" && paradigm !== "posse") return { status: "invalid", error: "Bitte den Stamm angeben." };
  stem = stem.normalize("NFC");

  const current = (await syncLexemes([vocab])).get(vocab.id);
  if (current?.status !== "unsure") return { status: "not-unsure", current: current?.status ?? "missing" };

  const lexeme: LexemeState = { status: "ok", reason: null, paradigm, stem, flags };
  const data = { ...lexeme, flags, source: "admin", fingerprint: fingerprint(vocab) };
  await prisma.latinLexeme.upsert({ where: { vocabId: vocab.id }, create: { vocabId: vocab.id, ...data }, update: data });
  return { status: "ok", lexeme };
}
