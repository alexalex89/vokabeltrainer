import { describe, it, expect, vi } from "vitest";
import type { Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, unlockedFrom } from "@/lib/latin/skills";
import { DEFAULT_OPENAI_MODEL, OPENAI_URL } from "@/lib/photo-import";
import { TextGenerationError, buildTextPrompt, buildTextSchema, generateText, mapGenerated, promptWords } from "@/lib/latin/text-ai";
import type { Book, BookWord } from "@/lib/latin/texts";

/** ALE-105: Texterzeugung ohne echten KI-Aufruf (fetch gemockt), eigene Beispielwörter. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, vocabId: string): Lexeme => ({ vocabId, paradigm, stem, lemma, flags: [] });
const base = { meanings: ["x"], stemForms: null, genitive: null, genus: null, irregular: false, simplePast: null, pastParticiple: null, reason: null };
const WORDS: BookWord[] = [
  { ...base, vocabId: "id-donum", lessonId: "l2", term: "dōnum", wordType: "noun", lexeme: lex("decl-o", "don", "donum", "id-donum") },
  { ...base, vocabId: "id-servus", lessonId: "l1", term: "servus", wordType: "noun", meanings: ["Sklave"], lexeme: lex("decl-o", "serv", "servus", "id-servus") },
  { ...base, vocabId: "id-laudare", lessonId: "l1", term: "laudāre", wordType: "verb", lexeme: lex("conj-a", "laud", "laudare", "id-laudare") },
  { ...base, vocabId: "id-videre", lessonId: "l1", term: "vidēre", wordType: "verb", lexeme: lex("conj-e", "vid", "videre", "id-videre") },
  { ...base, vocabId: "id-et", lessonId: "l1", term: "et", wordType: "other", lexeme: null },
  { ...base, vocabId: "id-bonus", lessonId: "l1", term: "bonus, a, um", wordType: "other", lexeme: null },
  { ...base, vocabId: "id-marcus", lessonId: "l1", term: "Mārcus", wordType: "noun", lexeme: null, reason: "Eigenname" },
];
const book = (over: Partial<Book> = {}): Book => ({ words: new Map(WORDS.map((w) => [w.vocabId, w])), selectedLessonIds: new Set(["l1"]), unlocked: ALL_UNLOCKED, ...over });

const reply = (content: unknown, init: { status?: number; refusal?: string } = {}) =>
  new Response(JSON.stringify({ choices: [{ message: { content: typeof content === "string" ? content : JSON.stringify(content), refusal: init.refusal ?? null } }] }), {
    status: init.status ?? 200,
  });

const GOOD = {
  titel: "Im Garten",
  uebersetzung: "Der Sklave lobt.",
  saetze: [{ woerter: [{ form: "Servus", wort: "w1", bestimmung: "nom.sg", rolle: "subjekt", teilsatz: 1, zeichen: "" }, { form: "laudat", wort: "w2", bestimmung: "3sg", rolle: "praedikat", teilsatz: 1, zeichen: "." }] }],
};

describe("promptWords (ALE-105)", () => {
  it("lists checkable words only, lesson words first, with their free forms and short refs", () => {
    const words = promptWords(book());
    expect(words.map((w) => [w.ref, w.vocabId, w.footnote])).toEqual([
      ["w1", "id-servus", false],
      ["w2", "id-laudare", false],
      ["w3", "id-videre", false],
      ["w4", "id-et", false],
      ["w5", "id-donum", true],
    ]);
    expect(words[0].forms).toContainEqual({ key: "akk.pl", form: "servos" });
    expect(words[3].forms).toEqual([]);
  });

  it("leaves out declinable other words such as adjectives", () => {
    expect(promptWords(book()).map((w) => w.vocabId)).not.toContain("id-bonus");
  });

  it("leaves out nouns and verbs without a free form in the chosen lessons", () => {
    const unlocked = unlockedFrom([{ skills: ["subst.nom", "subst.dekl-o", "verb.3p", "verb.konj-a"] }]);
    const words = promptWords(book({ unlocked }));
    expect(words.map((w) => w.vocabId)).not.toContain("id-videre");
    expect(words.find((w) => w.vocabId === "id-servus")!.forms.map((f) => f.key)).toEqual(["nom.sg", "nom.pl"]);
  });
});

describe("prompt and schema (ALE-105)", () => {
  it("names the words with refs and forms but no database ids", () => {
    const prompt = buildTextPrompt(promptWords(book()));
    expect(prompt).toContain("w1 | servus | Substantiv | Sklave | Formen: nom.sg=servus");
    expect(prompt).toContain("Zusatzwörter (mit Fußnote):");
    expect(prompt).not.toContain("id-servus");
    expect(prompt).toContain("w4 | et | unveränderlich | x | Form: et");
    expect(prompt).toMatch(/ohne Längenzeichen/);
  });

  it("is a strict schema with fixed keys, roles and punctuation", () => {
    const s = JSON.stringify(buildTextSchema());
    expect(s).toContain('"nom.sg"');
    expect(s).toContain('"praedikatsnomen"');
    expect(s).not.toContain("abl");
  });
});

describe("mapGenerated (ALE-105)", () => {
  it("maps refs back to vocab ids; unknown refs become null", () => {
    const words = promptWords(book());
    const content = mapGenerated({ ...GOOD, saetze: [{ woerter: [{ ...GOOD.saetze[0].woerter[0], wort: "w99" }, GOOD.saetze[0].woerter[1]] }] }, words);
    expect(content.sentences[0].words.map((w) => w.wordId)).toEqual([null, "id-laudare"]);
    expect(content.title).toBe("Im Garten");
  });

  it("rejects answers that break the structure or the limits", () => {
    expect(() => mapGenerated({ ...GOOD, saetze: [] }, promptWords(book()))).toThrow(TextGenerationError);
    expect(() => mapGenerated({ ...GOOD, titel: "" }, promptWords(book()))).toThrow(TextGenerationError);
    expect(() => mapGenerated({ ...GOOD, uebersetzung: "" }, promptWords(book()))).toThrow(TextGenerationError);
    expect(() => mapGenerated({ ...GOOD, saetze: [{ woerter: [null] }] }, promptWords(book()))).toThrow(TextGenerationError);
    expect(() => mapGenerated({ ...GOOD, saetze: [null] }, promptWords(book()))).toThrow(TextGenerationError);
  });
});

describe("generateText (ALE-105)", () => {
  const words = promptWords(book());

  it("needs OPENAI_API_KEY (503) and a checkable verb (422)", async () => {
    await expect(generateText({ words, apiKey: undefined })).rejects.toMatchObject({ status: 503 });
    await expect(generateText({ words: words.filter((w) => w.wordType !== "verb"), apiKey: "k" })).rejects.toMatchObject({ status: 422 });
  });

  it("calls OpenAI with the default model and a strict schema", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(reply(GOOD));
    const result = await generateText({ words, apiKey: "k", fetchImpl });
    expect(result.model).toBe(DEFAULT_OPENAI_MODEL);
    expect(result.content.sentences[0].words[1]).toMatchObject({ form: "laudat", wordId: "id-laudare", key: "3sg", role: "praedikat" });
    const [url, init] = fetchImpl.mock.calls[0];
    expect(url).toBe(OPENAI_URL);
    const body = JSON.parse(init.body);
    expect(body.model).toBe(DEFAULT_OPENAI_MODEL);
    expect(body.response_format.json_schema.strict).toBe(true);
    expect(init.headers.Authorization).toBe("Bearer k");
  });

  it("uses the configured model", async () => {
    const fetchImpl = vi.fn().mockResolvedValue(reply(GOOD));
    expect((await generateText({ words, apiKey: "k", model: "other-model", fetchImpl })).model).toBe("other-model");
    expect(JSON.parse(fetchImpl.mock.calls[0][1].body).model).toBe("other-model");
  });

  it("turns OpenAI failures into 502", async () => {
    const err = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(generateText({ words, apiKey: "k", fetchImpl: vi.fn().mockResolvedValue(new Response("nope", { status: 500 })) })).rejects.toMatchObject({ status: 502 });
    await expect(generateText({ words, apiKey: "k", fetchImpl: vi.fn().mockResolvedValue(reply(GOOD, { refusal: "no" })) })).rejects.toMatchObject({ status: 502 });
    await expect(generateText({ words, apiKey: "k", fetchImpl: vi.fn().mockResolvedValue(reply("{kaputt")) })).rejects.toMatchObject({ status: 502 });
    await expect(generateText({ words, apiKey: "k", fetchImpl: vi.fn().mockRejectedValue(new TypeError("offline")) })).rejects.toMatchObject({ status: 502 });
    await expect(generateText({ words, apiKey: "k", fetchImpl: vi.fn().mockResolvedValue(new Response("<html>", { status: 200 })) })).rejects.toMatchObject({ status: 502 });
    err.mockRestore();
  });
});
