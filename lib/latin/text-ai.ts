import { NOUN_KEYS, VERB_KEYS, describe, generate, isVerbKey, type FeatureKey } from "@/lib/latin/forms";
import { featuresFor } from "@/lib/latin/skills";
import { DEFAULT_OPENAI_MODEL, OPENAI_TIMEOUT_MS, OPENAI_URL } from "@/lib/photo-import";
import { PUNCTUATION, TEXT_ROLES, otherForms, parseTextContent, type Book, type TextContent } from "@/lib/latin/texts";

/**
 * Texterzeugung per OpenAI (ALE-105), Muster wie der Foto-Import (lib/photo-import.ts): strukturierte Antwort per
 * json_schema, derselbe Zugang (`OPENAI_API_KEY`, `OPENAI_MODEL` bzw. Default). Der Prompt ist allgemein; die Wörter und
 * erlaubten Formen kommen aus dem Buch. Die KI sieht nur kurze Nummern (w1, w2, …), keine Datenbank-Ids.
 */

export class TextGenerationError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "TextGenerationError";
  }
}

export interface PromptWord {
  ref: string;
  vocabId: string;
  term: string;
  wordType: string;
  meanings: string[];
  /** Nicht in den gewählten Lektionen: nur sparsam verwenden, bekommt eine Fußnote. */
  footnote: boolean;
  /** Erlaubte Formen (nur Verben und Substantive). */
  forms: { key: FeatureKey; form: string }[];
}

/**
 * Wörter für den Prompt: nur prüfbare – Verben und Substantive mit Klassifikation und mindestens einer freien Form, dazu
 * sonstige Wörter. Wörter der gewählten Lektionen zuerst.
 */
export function promptWords(book: Book): PromptWord[] {
  const words = [...book.words.values()].flatMap((bw) => {
    const footnote = !book.selectedLessonIds.has(bw.lessonId);
    const base = { vocabId: bw.vocabId, term: bw.term, wordType: bw.wordType, meanings: bw.meanings, footnote };
    if (bw.wordType !== "verb" && bw.wordType !== "noun") return otherForms(bw.term).length ? [{ ...base, forms: [] }] : [];
    if (!bw.lexeme) return [];
    const free = featuresFor(bw.lexeme, book.unlocked);
    const forms = generate(bw.lexeme).filter((f) => free.has(f.key));
    return forms.length ? [{ ...base, forms }] : [];
  });
  words.sort((a, b) => Number(a.footnote) - Number(b.footnote));
  return words.map((w, i) => ({ ref: `w${i + 1}`, ...w }));
}

const WORD_TYPE_LABEL: Record<string, string> = { verb: "Verb", noun: "Substantiv" };

function wordLine(w: PromptWord): string {
  const kind = WORD_TYPE_LABEL[w.wordType] ?? "unveränderlich";
  const forms = w.forms.length ? ` | Formen: ${w.forms.map((f) => `${f.key}=${f.form}`).join(", ")}` : ` | Form: ${otherForms(w.term).join(" oder ")}`;
  return `${w.ref} | ${w.term} | ${kind} | ${w.meanings.join("; ")}${forms}`;
}

export function buildTextPrompt(words: readonly PromptWord[]): string {
  const keys = [...VERB_KEYS, ...NOUN_KEYS].map((k) => `${k} = ${describe(k)}`).join(", ");
  const main = words.filter((w) => !w.footnote);
  const extra = words.filter((w) => w.footnote);
  return [
    "Du schreibst einen kurzen lateinischen Übungstext (3 bis 6 Sätze, 25 bis 50 Wörter) für Schüler im ersten Lateinjahr, mit einer deutschen Musterübersetzung.",
    "Verwende ausschließlich Wörter aus den Listen unten, und zwar nur in den dort angegebenen Formen; schreibe ohne Längenzeichen.",
    "Keine Eigennamen, keine Adjektive in gebeugter Form, keine Präpositionen mit Ablativ, kein Genitiv, kein Ablativ, keine anderen Zeiten als Präsens Aktiv.",
    "Verwende überwiegend die Lernwörter. Zusatzwörter nur sparsam (höchstens drei verschiedene); sie bekommen im Text eine Fußnote.",
    "Grammatik: Das Prädikat stimmt in Person und Numerus mit dem Subjekt überein (3. Person; mehrere mit et verbundene Subjekte → Plural). posse nicht verwenden. esse nur ohne Objekt, gegebenenfalls mit Prädikatsnomen im Nominativ.",
    `Gib jedes Wort einzeln an: form (wie im Text), wort (die Nummer aus der Liste, z. B. "w3"), bestimmung (Schlüssel der Form aus der Liste; null bei unveränderlichen Wörtern), rolle (${TEXT_ROLES.join(", ")}; sonstiges nur bei unveränderlichen Wörtern), teilsatz (1, 2, … innerhalb des Satzes; jeder Teilsatz hat genau ein Prädikat), zeichen (Satzzeichen direkt nach dem Wort oder "").`,
    `Schlüssel: ${keys}.`,
    "",
    "Lernwörter:",
    ...main.map(wordLine),
    ...(extra.length ? ["", "Zusatzwörter (mit Fußnote):", ...extra.map(wordLine)] : []),
  ].join("\n");
}

export function buildTextSchema() {
  return {
    type: "object",
    additionalProperties: false,
    required: ["titel", "saetze", "uebersetzung"],
    properties: {
      titel: { type: "string", description: "Kurzer deutscher Titel." },
      saetze: {
        type: "array",
        items: {
          type: "object",
          additionalProperties: false,
          required: ["woerter"],
          properties: {
            woerter: {
              type: "array",
              items: {
                type: "object",
                additionalProperties: false,
                required: ["form", "wort", "bestimmung", "rolle", "teilsatz", "zeichen"],
                properties: {
                  form: { type: "string" },
                  wort: { type: "string", description: "Nummer aus der Wortliste, z. B. w3." },
                  bestimmung: { type: ["string", "null"], enum: [...VERB_KEYS, ...NOUN_KEYS, null] },
                  rolle: { type: "string", enum: [...TEXT_ROLES] },
                  teilsatz: { type: "integer" },
                  zeichen: { type: "string", enum: [...PUNCTUATION] },
                },
              },
            },
          },
        },
      },
      uebersetzung: { type: "string", description: "Deutsche Musterübersetzung des ganzen Textes." },
    },
  };
}

interface RawWord {
  form?: unknown;
  wort?: unknown;
  bestimmung?: unknown;
  rolle?: unknown;
  teilsatz?: unknown;
  zeichen?: unknown;
}

/** Antwort der KI → Textstruktur; Nummern werden auf Vokabel-Ids zurückgeführt (unbekannte → null, später ein Prüffehler). */
export function mapGenerated(raw: unknown, words: readonly PromptWord[]): TextContent {
  const byRef = new Map(words.map((w) => [w.ref, w.vocabId]));
  const r = (typeof raw === "object" && raw !== null ? raw : {}) as { titel?: unknown; saetze?: unknown; uebersetzung?: unknown };
  const sentences = (Array.isArray(r.saetze) ? r.saetze : []).map((s) => ({
    words: (Array.isArray((s as { woerter?: unknown })?.woerter) ? (s as { woerter: unknown[] }).woerter : []).map((x) => (typeof x === "object" && x !== null ? (x as RawWord) : {})).map((w) => ({
      form: typeof w.form === "string" ? w.form.trim() : w.form,
      wordId: typeof w.wort === "string" ? (byRef.get(w.wort.trim()) ?? null) : null,
      key: w.bestimmung ?? null,
      role: w.rolle,
      clause: w.teilsatz,
      punct: w.zeichen,
    })),
  }));
  const parsed = parseTextContent({ title: r.titel, translation: r.uebersetzung, sentences });
  if (!parsed.ok) throw new TextGenerationError(`Antwort der KI passt nicht zum erwarteten Aufbau (${parsed.error}).`, 502);
  return parsed.value;
}

export interface GenerateOptions {
  words: readonly PromptWord[];
  apiKey: string | undefined;
  model?: string;
  fetchImpl?: typeof fetch;
}

export async function generateText(opts: GenerateOptions): Promise<{ content: TextContent; model: string }> {
  if (!opts.apiKey) throw new TextGenerationError("Texterzeugung ist nicht eingerichtet (OPENAI_API_KEY fehlt).", 503);
  if (!opts.words.some((w) => !w.footnote && w.forms.some((f) => isVerbKey(f.key)))) {
    throw new TextGenerationError("Die gewählten Lektionen haben kein prüfbares Verb mit freigeschalteter Form.", 422);
  }
  const model = opts.model || DEFAULT_OPENAI_MODEL;
  const body = {
    model,
    messages: [
      { role: "system", content: buildTextPrompt(opts.words) },
      { role: "user", content: "Schreibe einen neuen Übungstext." },
    ],
    response_format: { type: "json_schema", json_schema: { name: "lateintext", strict: true, schema: buildTextSchema() } },
  };

  let res: Response;
  try {
    res = await (opts.fetchImpl ?? fetch)(OPENAI_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${opts.apiKey}` },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(OPENAI_TIMEOUT_MS),
    });
  } catch (error) {
    const timeout = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    throw new TextGenerationError(timeout ? "Die Texterzeugung hat zu lange gedauert." : "OpenAI ist nicht erreichbar.", 502);
  }
  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("OpenAI error", res.status, detail.slice(0, 500));
    throw new TextGenerationError(`Texterzeugung fehlgeschlagen (OpenAI ${res.status}).`, 502);
  }
  let json: { choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
  try {
    json = await res.json();
  } catch {
    throw new TextGenerationError("Antwort von OpenAI war kein gültiges JSON.", 502);
  }
  const message = json.choices?.[0]?.message;
  if (message?.refusal) throw new TextGenerationError(`Texterzeugung abgelehnt: ${message.refusal}`, 502);
  let parsed: unknown;
  try {
    parsed = JSON.parse(message?.content ?? "");
  } catch {
    throw new TextGenerationError("Antwort der KI war kein gültiges JSON.", 502);
  }
  return { content: mapGenerated(parsed, opts.words), model };
}
