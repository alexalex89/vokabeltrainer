import { describe, it, expect } from "vitest";
import { bookForms, shuffle, toStudyVocab, type StudyVocab } from "@/lib/study";
import { vocabRow } from "./helpers";

const vocab = (over: Partial<StudyVocab> = {}): StudyVocab => ({
  id: "v1",
  term: "servus",
  meanings: ["Sklave"],
  wordType: "noun",
  stemForms: null,
  genitive: null,
  genus: null,
  irregular: false,
  simplePast: null,
  pastParticiple: null,
  example: null,
  ...over,
});

describe("toStudyVocab", () => {
  it("keeps the fields for the list and splits the meanings, without progress or lesson data", () => {
    const v = toStudyVocab(vocabRow({ progress: [{ box: 3 }] }));
    expect(v).toEqual({
      id: "v1",
      term: "servus",
      meanings: ["Sklave", "Diener"],
      wordType: "noun",
      stemForms: null,
      genitive: "servī",
      genus: "m",
      irregular: false,
      simplePast: null,
      pastParticiple: null,
      example: "Servus laborat.",
    });
  });
});

describe("bookForms", () => {
  it("latin noun: genitive and genus like in the book", () => {
    expect(bookForms(vocab({ genitive: "servī", genus: "m" }))).toBe(", servī m.");
  });

  it("latin verb: stem forms after a comma", () => {
    expect(bookForms(vocab({ term: "vocāre", wordType: "verb", stemForms: "vocō, vocāvī, vocātum" }))).toBe(", vocō, vocāvī, vocātum");
  });

  it("english irregular verb: past forms with dashes, only the given ones", () => {
    expect(bookForms(vocab({ term: "to go", wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone" }))).toBe(" – went – gone");
    expect(bookForms(vocab({ term: "to go", wordType: "verb", irregular: true, simplePast: "went" }))).toBe(" – went");
    expect(bookForms(vocab({ term: "to go", wordType: "verb", irregular: true }))).toBe("");
  });

  it("nothing for other words or missing parts", () => {
    expect(bookForms(vocab({ term: "et", wordType: "other" }))).toBe("");
    expect(bookForms(vocab({ genus: "f" }))).toBe(" f.");
    expect(bookForms(vocab({ genitive: "  " }))).toBe("");
  });
});

describe("shuffle", () => {
  it("returns a permutation and leaves the input unchanged", () => {
    const input = [1, 2, 3, 4, 5];
    const out = shuffle(input);
    expect([...out].sort()).toEqual(input);
    expect(input).toEqual([1, 2, 3, 4, 5]);
  });

  it("is deterministic with an injected random function", () => {
    expect(shuffle([1, 2, 3, 4], () => 0)).toEqual([2, 3, 4, 1]);
    expect(shuffle([1, 2, 3, 4], () => 0.999)).toEqual([1, 2, 3, 4]);
  });
});
