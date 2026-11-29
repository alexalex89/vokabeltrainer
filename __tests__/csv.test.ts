import { describe, it, expect } from "vitest";
import { parseCsv, importCsv, exportCsv, CSV_COLUMNS } from "@/lib/csv";
import { parseVocabDraft } from "@/lib/vocab-input";
import type { VocabDraft } from "@/lib/types";

describe("parseCsv", () => {
  it("parses quoted fields with delimiters, quotes and newlines", () => {
    const rows = parseCsv('a;b;c\r\n"x;y";"he said ""hi""";"line1\nline2"\r\n', ";");
    expect(rows.map((r) => r.fields)).toEqual([
      ["a", "b", "c"],
      ["x;y", 'he said "hi"', "line1\nline2"],
    ]);
  });

  it("reports the starting line of each record", () => {
    const rows = parseCsv('h\n"multi\nline"\nnext\n', ";");
    expect(rows.map((r) => r.line)).toEqual([1, 2, 4]);
  });

  it("skips blank lines", () => {
    expect(parseCsv("a\n\nb\n", ";").map((r) => r.fields)).toEqual([["a"], ["b"]]);
  });
});

describe("importCsv", () => {
  it("detects ; as delimiter and maps columns by header name", () => {
    const csv = "begriff;bedeutungen;wortart;genitiv;genus\nservus;Sklave, Diener;substantiv;servī;m\n";
    const { drafts, errors } = importCsv(csv);
    expect(errors).toEqual([]);
    expect(drafts).toEqual([
      expect.objectContaining({ term: "servus", meanings: ["Sklave", "Diener"], wordType: "noun", genitive: "servī", genus: "m" }),
    ]);
  });

  it("detects , as delimiter and tolerates a BOM and header case", () => {
    const csv = '﻿Begriff,Bedeutungen,Unregelmaessig,Simple_Past,Past_Participle\n"to go","gehen",ja,went,gone\n';
    const { drafts, errors } = importCsv(csv);
    expect(errors).toEqual([]);
    expect(drafts[0]).toMatchObject({ term: "to go", meanings: ["gehen"], irregular: true, simplePast: "went", pastParticiple: "gone" });
  });

  it("reports row errors with line numbers and keeps valid rows", () => {
    const csv = "begriff;bedeutungen;wortart\n;leer;verb\namare;lieben;verb\nx;y;quatsch\n";
    const { drafts, errors } = importCsv(csv);
    expect(drafts).toHaveLength(1);
    expect(errors.map((e) => e.line)).toEqual([2, 4]);
  });

  it("rejects a file without begriff column", () => {
    const { drafts, errors } = importCsv("foo;bar\n1;2\n");
    expect(drafts).toEqual([]);
    expect(errors[0]).toMatchObject({ line: 1 });
  });
});

describe("exportCsv", () => {
  const vocabs: VocabDraft[] = [
    {
      term: "laudāre",
      meanings: ["loben", "preisen"],
      wordType: "verb",
      stemForms: "laudō, laudāvī, laudātum",
      genitive: null,
      genus: null,
      irregular: false,
      simplePast: null,
      pastParticiple: null,
      example: 'Magister "discipulum" laudat; bene.',
    },
  ];

  it("starts with a BOM and the header", () => {
    const out = exportCsv(vocabs);
    expect(out.startsWith("﻿" + CSV_COLUMNS.join(";") + "\r\n")).toBe(true);
  });

  it("round-trips through importCsv", () => {
    const { drafts, errors } = importCsv(exportCsv(vocabs));
    expect(errors).toEqual([]);
    expect(drafts).toEqual(vocabs);
  });
});

describe("parseVocabDraft", () => {
  it("normalises strings, meanings and genus", () => {
    const r = parseVocabDraft({ term: " servus ", meanings: "Sklave, Diener", wordType: "noun", genitive: " -ī ", genus: "m.", example: "" });
    expect(r).toEqual({
      ok: true,
      value: {
        term: "servus",
        meanings: ["Sklave", "Diener"],
        wordType: "noun",
        stemForms: null,
        genitive: "-ī",
        genus: "m",
        irregular: false,
        simplePast: null,
        pastParticiple: null,
        example: null,
      },
    });
  });

  it("requires term and at least one meaning", () => {
    expect(parseVocabDraft({ term: "", meanings: ["x"] }).ok).toBe(false);
    expect(parseVocabDraft({ term: "x", meanings: [] }).ok).toBe(false);
    expect(parseVocabDraft({ term: "x", meanings: [" ", ""] }).ok).toBe(false);
  });

  it("rejects unknown word types and genus", () => {
    expect(parseVocabDraft({ term: "x", meanings: ["y"], wordType: "adjektiv" }).ok).toBe(false);
    expect(parseVocabDraft({ term: "x", meanings: ["y"], genus: "q" }).ok).toBe(false);
  });

  it("rejects non-object input", () => {
    expect(parseVocabDraft(null).ok).toBe(false);
    expect(parseVocabDraft("x").ok).toBe(false);
  });
});
