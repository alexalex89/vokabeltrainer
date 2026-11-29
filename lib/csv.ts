import { parseVocabDraft } from "@/lib/vocab-input";
import type { VocabDraft } from "@/lib/types";

export const CSV_COLUMNS = [
  "begriff",
  "bedeutungen",
  "wortart",
  "stammformen",
  "genitiv",
  "genus",
  "unregelmaessig",
  "simple_past",
  "past_participle",
  "beispiel",
] as const;
type Column = (typeof CSV_COLUMNS)[number];

const COLUMN_TO_FIELD: Record<Column, keyof VocabDraft> = {
  begriff: "term",
  bedeutungen: "meanings",
  wortart: "wordType",
  stammformen: "stemForms",
  genitiv: "genitive",
  genus: "genus",
  unregelmaessig: "irregular",
  simple_past: "simplePast",
  past_participle: "pastParticiple",
  beispiel: "example",
};

const WORD_TYPE_EXPORT: Record<VocabDraft["wordType"], string> = {
  verb: "verb",
  noun: "substantiv",
  other: "sonstige",
};

export interface CsvRecord {
  line: number;
  fields: string[];
}

export interface CsvError {
  line: number;
  message: string;
}

/** RFC-4180-Parser; liefert pro Datensatz die Zeile, in der er beginnt. Leere Zeilen werden übersprungen. */
export function parseCsv(text: string, delimiter: string): CsvRecord[] {
  const records: CsvRecord[] = [];
  let fields: string[] = [];
  let field = "";
  let inQuotes = false;
  let line = 1;
  let recordLine = 1;

  const endRecord = () => {
    fields.push(field);
    if (!(fields.length === 1 && fields[0] === "")) records.push({ line: recordLine, fields });
    fields = [];
    field = "";
  };

  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else inQuotes = false;
      } else {
        if (ch === "\n") line++;
        field += ch;
      }
      continue;
    }
    if (ch === '"' && field.trim() === "") {
      field = "";
      inQuotes = true;
    }
    else if (ch === delimiter) {
      fields.push(field);
      field = "";
    } else if (ch === "\r") continue;
    else if (ch === "\n") {
      endRecord();
      line++;
      recordLine = line;
    } else field += ch;
  }
  if (field !== "" || fields.length > 0) endRecord();
  return records;
}

function detectDelimiter(headerLine: string): string {
  const semis = (headerLine.match(/;/g) ?? []).length;
  const commas = (headerLine.match(/,/g) ?? []).length;
  return commas > semis ? "," : ";";
}

export function importCsv(input: string): { drafts: VocabDraft[]; errors: CsvError[] } {
  const text = input.replace(/^﻿/, "");
  const delimiter = detectDelimiter(text.split(/\r?\n/, 1)[0] ?? "");
  const [header, ...rows] = parseCsv(text, delimiter);
  if (!header) return { drafts: [], errors: [{ line: 1, message: "Datei ist leer" }] };

  const columns = header.fields.map((h) => h.trim().toLowerCase());
  if (!columns.includes("begriff")) {
    return { drafts: [], errors: [{ line: 1, message: `Spalte „begriff“ fehlt (erwartet: ${CSV_COLUMNS.join(";")})` }] };
  }

  const drafts: VocabDraft[] = [];
  const errors: CsvError[] = [];
  for (const row of rows) {
    const raw: Record<string, string> = {};
    columns.forEach((col, i) => {
      const field = COLUMN_TO_FIELD[col as Column];
      if (field) raw[field] = row.fields[i] ?? "";
    });
    const parsed = parseVocabDraft(raw);
    if (parsed.ok) drafts.push(parsed.value);
    else errors.push({ line: row.line, message: parsed.error });
  }
  return { drafts, errors };
}

function quote(value: string): string {
  return /[";\r\n]/.test(value) || value !== value.trim() ? `"${value.replace(/"/g, '""')}"` : value;
}

function rowValues(v: VocabDraft): string[] {
  const values: Record<Column, string> = {
    begriff: v.term,
    bedeutungen: v.meanings.join(", "),
    wortart: WORD_TYPE_EXPORT[v.wordType],
    stammformen: v.stemForms ?? "",
    genitiv: v.genitive ?? "",
    genus: v.genus ?? "",
    unregelmaessig: v.irregular ? "ja" : "",
    simple_past: v.simplePast ?? "",
    past_participle: v.pastParticiple ?? "",
    beispiel: v.example ?? "",
  };
  return CSV_COLUMNS.map((c) => values[c]);
}

function toCsv(lines: string[][]): string {
  return "\uFEFF" + lines.map((l) => l.map(quote).join(";")).join("\r\n") + "\r\n";
}

export function exportCsv(vocabs: VocabDraft[]): string {
  return toCsv([[...CSV_COLUMNS], ...vocabs.map(rowValues)]);
}

/** Sammel-Export (ALE-88): vorne Buch und Lektion, dann das bekannte Format. Der Import ignoriert die Zusatzspalten. */
export const BULK_CSV_COLUMNS = ["buch", "lektion", ...CSV_COLUMNS] as const;

/** Höchstzahl markierter Lektionen pro Sammel-Export (hält die URL kurz). */
export const MAX_BULK_LESSONS = 200;

export function exportBulkCsv(rows: { book: string; lesson: string; vocab: VocabDraft }[]): string {
  return toCsv([[...BULK_CSV_COLUMNS], ...rows.map((r) => [r.book, r.lesson, ...rowValues(r.vocab)])]);
}
