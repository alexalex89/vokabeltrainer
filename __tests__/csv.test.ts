import { describe, it, expect } from "vitest";
import { parseCsv, importCsv, exportCsv, exportBulkCsv, CSV_COLUMNS, BULK_CSV_COLUMNS, MAX_BULK_LESSONS } from "@/lib/csv";
import { parseVocabDraft, splitMeanings } from "@/lib/vocab-input";
import { toEditable, toPayload } from "@/components/admin/vocab-fields";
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

  it("treats a quote after leading whitespace as a quoted field", () => {
    expect(parseCsv('a; "b;c";d\n', ";").map((r) => r.fields)).toEqual([["a", "b;c", "d"]]);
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

describe("splitMeanings", () => {
  it("splits on comma and semicolon outside parentheses only", () => {
    expect(splitMeanings("sich freuen (über, an), froh sein; lachen")).toEqual(["sich freuen (über, an)", "froh sein", "lachen"]);
  });
  it("keeps array entries intact", () => {
    expect(splitMeanings(["sich freuen (über, an)", " "])).toEqual(["sich freuen (über, an)"]);
  });
});

describe("meanings round trips", () => {
  const d: VocabDraft = {
    term: "gaudēre",
    meanings: ["sich freuen (über, an)", "froh sein"],
    wordType: "verb",
    stemForms: "gaudeō, gāvīsus sum",
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    example: null,
  };

  it("survives review view editing (draft → editable → payload → parse)", () => {
    expect(parseVocabDraft(toPayload(toEditable(d)))).toEqual({ ok: true, value: d });
  });

  it("survives CSV export → import", () => {
    expect(importCsv(exportCsv([d])).drafts).toEqual([d]);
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

  it("accepts the same genus words as the grading", () => {
    for (const [word, g] of [["männlich", "m"], ["weiblich", "f"], ["sächlich", "n"], ["Femininum", "f"]]) {
      expect(parseVocabDraft({ term: "x", meanings: ["y"], genus: word })).toMatchObject({ ok: true, value: { genus: g } });
    }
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

describe("exportBulkCsv (ALE-88)", () => {
  const draft = (term: string, over: Partial<VocabDraft> = {}): VocabDraft => ({
    term,
    meanings: ["x"],
    wordType: "other",
    stemForms: null,
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    example: null,
    ...over,
  });

  it("puts buch and lektion in front of the known columns", () => {
    expect(BULK_CSV_COLUMNS).toEqual(["buch", "lektion", ...CSV_COLUMNS]);
    const out = exportBulkCsv([
      { book: "Latein", lesson: "Wortschatz 1", vocab: draft("et", { meanings: ["und", "auch"] }) },
      { book: "Latein", lesson: "Wortschatz 2", vocab: draft("monēre", { wordType: "verb", stemForms: "moneō" }) },
    ]);
    expect(out).toBe(
      "\uFEFF" +
        ["buch;lektion;" + CSV_COLUMNS.join(";"), "Latein;Wortschatz 1;et;und, auch;sonstige;;;;;;;", "Latein;Wortschatz 2;monēre;x;verb;moneō;;;;;;"].join("\r\n") +
        "\r\n",
    );
  });

  it("quotes book and lesson names with delimiters or quotes", () => {
    const out = exportBulkCsv([{ book: 'Buch "A"', lesson: "Lektion 1; Rom", vocab: draft("et") }]);
    expect(out.split("\r\n")[1].startsWith('"Buch ""A""";"Lektion 1; Rom";et;')).toBe(true);
  });

  it("stays importable: the extra columns are ignored", () => {
    const vocab = draft("servus", { meanings: ["Sklave", "Diener"], wordType: "noun", genus: "m", example: "Servus venit." });
    const { drafts, errors } = importCsv(exportBulkCsv([{ book: "B", lesson: "L", vocab }]));
    expect(errors).toEqual([]);
    expect(drafts).toEqual([vocab]);
  });

  it("only exports the header without rows", () => {
    expect(exportBulkCsv([])).toBe("\uFEFFbuch;lektion;" + CSV_COLUMNS.join(";") + "\r\n");
  });

  it("has a sane limit for selected lessons", () => {
    expect(MAX_BULK_LESSONS).toBe(200);
  });
});
