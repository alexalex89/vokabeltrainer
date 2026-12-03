import { prisma } from "@/lib/prisma";
import { classifyLatin, fingerprint, parseHeadword, type LatinVocab } from "@/lib/latin/classify";
import { FLAGS, NOUN_PARADIGMS, VERB_PARADIGMS, plain, type Flag, type Lexeme, type Paradigm } from "@/lib/latin/forms";

/**
 * Gespeicherte Klassifikation (Tabelle LatinLexeme, ALE-99). Wird beim Lesen nachgezogen: fehlt die Zeile oder hat
 * sich der Fingerabdruck geändert, wird neu klassifiziert (Quelle "auto"). Eine vom Admin bestätigte Zeile (Quelle
 * "admin", kommt nach dem Sprint) gilt nach einer Änderung wieder als unsicher.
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
