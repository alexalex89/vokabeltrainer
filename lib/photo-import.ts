import { parseVocabDraft } from "@/lib/vocab-input";
import { LANGUAGE_LABELS, type Language, type VocabDraft } from "@/lib/types";

export const DEFAULT_OPENAI_MODEL = "gpt-4.1-mini";
export const OPENAI_URL = "https://api.openai.com/v1/chat/completions";
export const OPENAI_TIMEOUT_MS = 90_000;

export class PhotoImportError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
    this.name = "PhotoImportError";
  }
}

const nullableString = { type: ["string", "null"] } as const;
const meanings = {
  type: "array",
  items: { type: "string" },
  description: "Deutsche Bedeutungen, jede als eigener Eintrag. Keine Beispielsätze.",
} as const;
const beispiel = {
  type: ["string", "null"],
  description: "Beispielsatz oder Wendung aus der Beispielspalte, sonst null. Niemals Bedeutungen hier eintragen.",
} as const;

const LATIN_ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["latein", "bedeutungen", "wortart", "stammformen", "genitiv", "genus", "beispiel"],
  properties: {
    latein: { type: "string", description: "Lateinisches Lemma wie im Buch, mit Längenzeichen falls vorhanden." },
    bedeutungen: meanings,
    wortart: { type: "string", enum: ["verb", "substantiv", "sonstige"] },
    stammformen: {
      ...nullableString,
      description:
        "Nur bei Verben und nur wenn auf dem Foto angegeben: genau die dort genannten Stammformen OHNE das Lemma, kommagetrennt (z. B. 'moneō' oder 'laudō, laudāvī, laudātum'); nichts ergänzen; sonst null.",
    },
    genitiv: {
      ...nullableString,
      description:
        "Nur bei Substantiven und nur wenn auf dem Foto angegeben: der VOLLE Genitiv Singular (z. B. 'servī', nicht '-ī'); steht kein Genitiv auf dem Foto, null.",
    },
    genus: { type: ["string", "null"], enum: ["m", "f", "n", null], description: "Nur bei Substantiven, sonst null." },
    beispiel,
  },
} as const;

const ENGLISH_ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["englisch", "bedeutungen", "wortart", "unregelmaessig", "simple_past", "past_participle", "beispiel"],
  properties: {
    englisch: {
      type: "string",
      description: "Englisches Wort oder Wendung, Verben mit 'to'. Mehrere gleichwertige Schreibweisen mit '/' trennen.",
    },
    bedeutungen: meanings,
    wortart: { type: "string", enum: ["verb", "substantiv", "sonstige"] },
    unregelmaessig: { type: "boolean", description: "true nur bei unregelmäßigen Verben." },
    simple_past: { ...nullableString, description: "Nur bei unregelmäßigen Verben, Alternativen mit '/' (z. B. 'was/were')." },
    past_participle: { ...nullableString, description: "Nur bei unregelmäßigen Verben, Alternativen mit '/'." },
    beispiel,
  },
} as const;

/** Französisch (ALE-97): Begriff wie im Buch, Genus nur, wenn das Buch es eigens angibt. */
const FRENCH_ITEM = {
  type: "object",
  additionalProperties: false,
  required: ["franzoesisch", "bedeutungen", "wortart", "genus", "beispiel"],
  properties: {
    franzoesisch: {
      type: "string",
      description: "Französisches Wort oder Wendung genau wie im Buch, mit Akzenten und mit Artikel, wenn er dort steht. Mehrere gleichwertige Schreibweisen mit '/' trennen.",
    },
    bedeutungen: meanings,
    wortart: { type: "string", enum: ["verb", "substantiv", "sonstige"] },
    genus: {
      type: ["string", "null"],
      enum: ["m", "f", null],
      description: "Nur bei Substantiven und nur, wenn das Buch das Genus eigens angibt (z. B. 'f.' oder 'm.'); sonst null.",
    },
    beispiel,
  },
} as const;

const ITEMS = { latein: LATIN_ITEM, englisch: ENGLISH_ITEM, franzoesisch: FRENCH_ITEM } as const;

export function buildSchema(language: Language) {
  return {
    type: "object",
    additionalProperties: false,
    required: ["vokabeln"],
    properties: {
      vokabeln: { type: "array", items: ITEMS[language] },
    },
  };
}

export function buildPrompt(language: Language, layoutHint: string): string {
  const lang = LANGUAGE_LABELS[language];
  const lines = [
    `Du extrahierst Vokabeln (${lang}–Deutsch) aus dem Foto einer Schulbuch-Vokabelseite.`,
    "Übernimm jede Vokabel der Seite genau einmal, in der Reihenfolge des Buchs. Erfinde nichts; unleserliche Einträge lässt du weg.",
    "Bedeutungen sind die deutschen Übersetzungen. Beispielsätze, Wendungen und Erläuterungen gehören ausschließlich in 'beispiel'.",
  ];
  if (language === "latein") {
    lines.push(
      "Ergänze keine Formen aus deinem Wissen: Was nicht auf dem Foto steht, ist null.",
      "Substantive: Genus m/f/n. Genitiv Singular nur, wenn er auf dem Foto steht; eine Abkürzung wie '-ī' dann voll ausschreiben.",
      "Verben: Stammformen nur, wenn sie auf dem Foto stehen, und nur die dort genannten (steht nur 'moneō', dann nur 'moneō'); ohne das Lemma selbst, kommagetrennt. Längenzeichen wie im Buch übernehmen.",
    );
  } else if (language === "franzoesisch") {
    lines.push(
      "Übernimm die Schreibweise exakt wie im Buch, mit allen Akzenten (é, è, ê, à, ç, ô, î, ï …) und Apostrophen.",
      "Substantive mit Artikel, wenn er im Buch steht. Genus m/f nur, wenn das Buch es eigens angibt, sonst null. Ergänze keine Formen aus deinem Wissen.",
    );
  } else {
    lines.push("Unregelmäßige Verben: Simple Past und Past Participle angeben; alternative Formen mit '/' trennen.");
  }
  if (layoutHint.trim()) lines.push(`Seitenlayout dieses Schulbuchs: ${layoutHint.trim()}`);
  return lines.join("\n");
}

interface LatinItem {
  latein: string;
  bedeutungen: string[];
  wortart: string;
  stammformen: string | null;
  genitiv: string | null;
  genus: string | null;
  beispiel: string | null;
}

interface FrenchItem {
  franzoesisch: string;
  bedeutungen: string[];
  wortart: string;
  genus: string | null;
  beispiel: string | null;
}

interface EnglishItem {
  englisch: string;
  bedeutungen: string[];
  wortart: string;
  unregelmaessig: boolean;
  simple_past: string | null;
  past_participle: string | null;
  beispiel: string | null;
}

export function mapItems(language: Language, items: unknown[]): { drafts: VocabDraft[]; skipped: string[] } {
  const drafts: VocabDraft[] = [];
  const skipped: string[] = [];
  for (const item of items) {
    const raw =
      language === "latein"
        ? (() => {
            const i = item as LatinItem;
            return {
              term: i.latein,
              meanings: i.bedeutungen,
              wordType: i.wortart,
              stemForms: i.wortart === "verb" ? i.stammformen : null,
              genitive: i.wortart === "substantiv" ? i.genitiv : null,
              genus: i.wortart === "substantiv" ? i.genus : null,
              example: i.beispiel,
            };
          })()
        : language === "franzoesisch"
        ? (() => {
            const i = item as FrenchItem;
            return { term: i.franzoesisch, meanings: i.bedeutungen, wordType: i.wortart, genus: i.wortart === "substantiv" ? i.genus : null, example: i.beispiel };
          })()
        : (() => {
            const i = item as EnglishItem;
            return {
              term: i.englisch,
              meanings: i.bedeutungen,
              wordType: i.wortart,
              irregular: i.unregelmaessig,
              simplePast: i.unregelmaessig ? i.simple_past : null,
              pastParticiple: i.unregelmaessig ? i.past_participle : null,
              example: i.beispiel,
            };
          })();
    const parsed = parseVocabDraft(raw, language);
    if (parsed.ok) drafts.push(parsed.value);
    else skipped.push(parsed.error);
  }
  return { drafts, skipped };
}

export interface ExtractOptions {
  image: Uint8Array;
  mimeType: string;
  language: Language;
  layoutHint: string;
  apiKey: string | undefined;
  model?: string;
  fetchImpl?: typeof fetch;
}

export async function extractVocabsFromImage(opts: ExtractOptions): Promise<{ drafts: VocabDraft[]; skipped: string[] }> {
  if (!opts.apiKey) throw new PhotoImportError("Foto-Import ist nicht eingerichtet (OPENAI_API_KEY fehlt).", 503);

  const dataUrl = `data:${opts.mimeType};base64,${Buffer.from(opts.image).toString("base64")}`;
  const body = {
    model: opts.model || DEFAULT_OPENAI_MODEL,
    messages: [
      { role: "system", content: buildPrompt(opts.language, opts.layoutHint) },
      {
        role: "user",
        content: [
          { type: "text", text: "Extrahiere alle Vokabeln dieser Seite." },
          { type: "image_url", image_url: { url: dataUrl, detail: "high" } },
        ],
      },
    ],
    response_format: {
      type: "json_schema",
      json_schema: { name: "vokabeln", strict: true, schema: buildSchema(opts.language) },
    },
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
    throw new PhotoImportError(timeout ? "Die Texterkennung hat zu lange gedauert." : "OpenAI ist nicht erreichbar.", 502);
  }

  if (!res.ok) {
    const detail = await res.text().catch(() => "");
    console.error("OpenAI error", res.status, detail.slice(0, 500));
    throw new PhotoImportError(`Texterkennung fehlgeschlagen (OpenAI ${res.status}).`, 502);
  }

  const json = (await res.json()) as { choices?: { message?: { content?: string | null; refusal?: string | null } }[] };
  const message = json.choices?.[0]?.message;
  if (message?.refusal) throw new PhotoImportError(`Texterkennung abgelehnt: ${message.refusal}`, 502);

  let parsed: { vokabeln?: unknown };
  try {
    parsed = JSON.parse(message?.content ?? "");
  } catch {
    throw new PhotoImportError("Antwort der Texterkennung war kein gültiges JSON.", 502);
  }
  if (!Array.isArray(parsed.vokabeln)) throw new PhotoImportError("Antwort der Texterkennung hat kein Feld 'vokabeln'.", 502);

  return mapItems(opts.language, parsed.vokabeln);
}
