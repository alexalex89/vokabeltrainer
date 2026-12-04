import { describe, it, expect } from "vitest";
import type { Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, unlockedFrom } from "@/lib/latin/skills";
import { TEXT_LIMITS, checkText, learnerView, parseTextContent, type Book, type BookWord, type TextContent, type TextWord } from "@/lib/latin/texts";

/** ALE-105: Prüfung KI-erzeugter Texte, mit eigenen Beispielwörtern (keine Buchtexte). */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });

function word(id: string, term: string, over: Partial<BookWord> = {}): BookWord {
  return {
    vocabId: id,
    lessonId: "l1",
    term,
    wordType: "other",
    meanings: ["x"],
    stemForms: null,
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    lexeme: null,
    reason: null,
    ...over,
  };
}
const noun = (id: string, term: string, l: Lexeme, over: Partial<BookWord> = {}) => word(id, term, { wordType: "noun", lexeme: { ...l, vocabId: id }, ...over });
const verb = (id: string, term: string, l: Lexeme, over: Partial<BookWord> = {}) => word(id, term, { wordType: "verb", lexeme: { ...l, vocabId: id }, ...over });

const WORDS: BookWord[] = [
  noun("puella", "puella", lex("decl-a", "puell", "puella"), { genitive: "puellae", genus: "f", meanings: ["Mädchen"] }),
  noun("servus", "servus", lex("decl-o", "serv", "servus"), { genitive: "servī", genus: "m", meanings: ["Sklave"] }),
  noun("amicus", "amīcus", lex("decl-o", "amic", "amicus"), { genitive: "amīcī", genus: "m", meanings: ["Freund"] }),
  noun("donum", "dōnum", lex("decl-o", "don", "donum", ["neuter"]), { genitive: "dōnī", genus: "n", meanings: ["Geschenk"], lessonId: "l2" }),
  verb("laudare", "laudāre", lex("conj-a", "laud", "laudare"), { stemForms: "laudō", meanings: ["loben"] }),
  verb("videre", "vidēre", lex("conj-e", "vid", "videre"), { stemForms: "videō", meanings: ["sehen"] }),
  verb("dare", "dare", lex("conj-a", "d", "dare"), { stemForms: "dō", meanings: ["geben"], lessonId: "l2" }),
  verb("esse", "esse", lex("esse", "", "esse"), { stemForms: "sum", meanings: ["sein"] }),
  verb("posse", "posse", lex("posse", "", "posse"), { stemForms: "possum", meanings: ["können"] }),
  word("et", "et", { meanings: ["und"] }),
  word("non", "nōn", { meanings: ["nicht"] }),
  word("bonus", "bonus, a, um", { meanings: ["gut"] }),
  word("ecce", "ecce/en", { meanings: ["sieh da!"] }),
  word("ad", "ad (+ Akk.)", { meanings: ["zu"] }),
  word("quid-agis", "quid agis", { meanings: ["wie geht es dir?"] }),
  word("Marcus", "Mārcus", { wordType: "noun", reason: "Eigenname" }),
];

const book = (over: Partial<Book> = {}): Book => ({
  words: new Map(WORDS.map((w) => [w.vocabId, w])),
  selectedLessonIds: new Set(["l1"]),
  unlocked: ALL_UNLOCKED,
  ...over,
});

const w = (form: string, wordId: string | null, key: TextWord["key"], role: TextWord["role"], punct: TextWord["punct"] = "", clause = 1): TextWord => ({ form, wordId, key, role, clause, punct });
const text = (...sentences: TextWord[][]): TextContent => ({ title: "Probe", translation: "Übersetzung", sentences: sentences.map((words) => ({ words })) });

const messages = (t: TextContent, b: Book = book()) => checkText(t, b).issues.map((i) => i.message);

describe("checkText (ALE-105)", () => {
  it("accepts a correct text with congruence, objects and particles", () => {
    const t = text(
      [w("Puella", "puella", "nom.sg", "subjekt"), w("servos", "servus", "akk.pl", "akk-objekt"), w("laudat", "laudare", "3sg", "praedikat", ".")],
      [w("Servi", "servus", "nom.pl", "subjekt"), w("et", "et", null, "sonstiges"), w("amici", "amicus", "nom.pl", "subjekt"), w("non", "non", null, "sonstiges"), w("vident", "videre", "3pl", "praedikat", ".")],
      [w("Amicus", "amicus", "nom.sg", "subjekt"), w("servus", "servus", "nom.sg", "praedikatsnomen"), w("est", "esse", "3sg", "praedikat", ".")],
    );
    const result = checkText(t, book());
    expect(result.issues).toEqual([]);
    expect(result.ok).toBe(true);
  });

  it("accepts macrons and capitals in the form, and an omitted subject in the 1st/2nd person", () => {
    const t = text([w("Vidēmus", "videre", "1pl", "praedikat", ".")], [w("Laudās", "laudare", "2sg", "praedikat", "?")]);
    expect(messages(t)).toEqual([]);
  });

  it("reports a form that does not match the analysis, with the right form", () => {
    const t = text([w("Puella", "puella", "nom.sg", "subjekt"), w("laudant", "laudare", "3sg", "praedikat", ".")]);
    const result = checkText(t, book());
    expect(result.ok).toBe(false);
    expect(result.issues).toEqual([expect.objectContaining({ sentence: 0, word: 1, message: expect.stringContaining("„laudat“") })]);
  });

  it("reports a missing or unfitting analysis", () => {
    expect(messages(text([w("Puella", "puella", null, "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Bestimmung/);
    expect(messages(text([w("Puella", "puella", "1sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Bestimmung/);
  });

  it("reports words that are not in the book or cannot be checked", () => {
    expect(messages(text([w("Roma", null, null, "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/nicht im Buch/);
    expect(messages(text([w("Roma", "unknown", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/nicht im Buch/);
    expect(messages(text([w("Marcus", "Marcus", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/nicht prüfbar.*Eigenname/);
  });

  it("checks other words against the headword only, alternatives with /", () => {
    expect(messages(text([w("ecce", "ecce", null, "sonstiges"), w("en", "ecce", null, "sonstiges"), w("vidēmus", "videre", "1pl", "praedikat")]))).toEqual([]);
    expect(messages(text([w("ad", "ad", null, "sonstiges"), w("vidēmus", "videre", "1pl", "praedikat")]))).toEqual([]);
    expect(messages(text([w("et", "et", "nom.sg", "sonstiges"), w("vidēmus", "videre", "1pl", "praedikat")]))[0]).toMatch(/keine Bestimmung/);
    expect(messages(text([w("et", "et", null, "subjekt"), w("vidēmus", "videre", "1pl", "praedikat")]))[0]).toMatch(/Rolle/);
  });

  it("does not accept declinable other words (adjectives, pronouns) or multi-word terms, since agreement cannot be checked", () => {
    // „Puella bonus est.“ – das Adjektiv kongruiert nicht, prüfen lässt es sich nicht
    const t = text([w("Puella", "puella", "nom.sg", "subjekt"), w("bonus", "bonus", null, "sonstiges"), w("est", "esse", "3sg", "praedikat", ".")]);
    expect(checkText(t, book()).ok).toBe(false);
    expect(messages(t)[0]).toMatch(/nicht prüfbar.*deklinierbar/);
    expect(messages(text([w("um", "bonus", null, "sonstiges"), w("vidēmus", "videre", "1pl", "praedikat")]))[0]).toMatch(/nicht prüfbar/);
    expect(messages(text([w("quid", "quid-agis", null, "sonstiges"), w("vidēmus", "videre", "1pl", "praedikat")]))[0]).toMatch(/nicht prüfbar/);
  });

  it("requires a sentence role for nouns and verbs that fits the case", () => {
    expect(messages(text([w("Puella", "puella", "nom.sg", "sonstiges"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Satzglied/);
    expect(messages(text([w("Puellam", "puella", "akk.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))).toContainEqual(expect.stringMatching(/Subjekt.*Nominativ/));
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("servo", "servus", "dat.sg", "akk-objekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Akkusativ/);
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "subjekt")]))).toContainEqual(expect.stringMatching(/Prädikat/));
  });

  it("checks subject-verb agreement in each clause", () => {
    expect(messages(text([w("Servi", "servus", "nom.pl", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Kongruenz.*Plural/);
    expect(messages(text([w("Servus", "servus", "nom.sg", "subjekt"), w("laudamus", "laudare", "1pl", "praedikat")]))[0]).toMatch(/Kongruenz/);
    expect(messages(text([w("Servus", "servus", "nom.sg", "subjekt"), w("et", "et", null, "sonstiges"), w("puella", "puella", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(
      /Kongruenz.*Plural/,
    );
    // zwei Teilsätze in einem Satz, jeder mit eigenem Prädikat
    const two = text([
      w("Servus", "servus", "nom.sg", "subjekt"),
      w("laudat", "laudare", "3sg", "praedikat", ","),
      w("puellae", "puella", "nom.pl", "subjekt", "", 2),
      w("vident", "videre", "3pl", "praedikat", ".", 2),
    ]);
    expect(messages(two)).toEqual([]);
  });

  it("requires exactly one predicate per clause", () => {
    expect(messages(text([w("Servus", "servus", "nom.sg", "subjekt")]))[0]).toMatch(/genau ein Prädikat/);
    expect(messages(text([w("Servus", "servus", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat"), w("videt", "videre", "3sg", "praedikat")]))[0]).toMatch(/genau ein Prädikat/);
  });

  it("applies the rules of the pattern sentences for esse and posse", () => {
    expect(messages(text([w("Servi", "servus", "nom.pl", "subjekt"), w("possunt", "posse", "3pl", "praedikat")]))[0]).toMatch(/posse/);
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("servum", "servus", "akk.sg", "akk-objekt"), w("est", "esse", "3sg", "praedikat")]))[0]).toMatch(/esse/);
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("servus", "servus", "nom.sg", "praedikatsnomen"), w("laudat", "laudare", "3sg", "praedikat")]))[0]).toMatch(/Prädikatsnomen/);
    expect(messages(text([w("Servi", "servus", "nom.pl", "subjekt"), w("amicus", "amicus", "nom.sg", "praedikatsnomen"), w("sunt", "esse", "3pl", "praedikat")]))[0]).toMatch(/Prädikatsnomen.*Numerus/);
  });

  it("only allows grammar of the chosen lessons", () => {
    const unlocked = unlockedFrom([{ skills: ["subst.nom", "subst.dekl-a", "subst.dekl-o", "verb.3p", "verb.konj-a"] }]);
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("laudat", "laudare", "3sg", "praedikat")]), book({ unlocked }))).toEqual([]);
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("servos", "servus", "akk.pl", "akk-objekt"), w("laudat", "laudare", "3sg", "praedikat")]), book({ unlocked }))[0]).toMatch(
      /noch nicht dran/,
    );
    expect(messages(text([w("Puella", "puella", "nom.sg", "subjekt"), w("videt", "videre", "3sg", "praedikat")]), book({ unlocked }))[0]).toMatch(/noch nicht dran/);
  });

  it("adds footnotes in the learning form for words outside the chosen lessons, once each", () => {
    const t = text(
      [w("Puella", "puella", "nom.sg", "subjekt"), w("servo", "servus", "dat.sg", "dat-objekt"), w("donum", "donum", "akk.sg", "akk-objekt"), w("dat", "dare", "3sg", "praedikat", ".")],
      [w("Servus", "servus", "nom.sg", "subjekt"), w("dona", "donum", "akk.pl", "akk-objekt"), w("laudat", "laudare", "3sg", "praedikat", ".")],
    );
    const result = checkText(t, book());
    expect(result.ok).toBe(true);
    expect(result.footnotes).toEqual([
      { n: 1, vocabId: "donum", learningForm: "dōnum, dōnī n.", meanings: ["Geschenk"] },
      { n: 2, vocabId: "dare", learningForm: "dare, dō", meanings: ["geben"] },
    ]);
    expect(result.footnoteOf).toEqual([
      [null, null, 1, 2],
      [null, 1, null],
    ]);
  });
});

describe("learnerView (ALE-105)", () => {
  it("returns only forms, punctuation and footnotes – no analyses, roles or word ids", () => {
    const t = text([w("Puella", "puella", "nom.sg", "subjekt"), w("donum", "donum", "akk.sg", "akk-objekt"), w("laudat", "laudare", "3sg", "praedikat", ".")]);
    const view = learnerView("t1", t, checkText(t, book()));
    expect(view).toEqual({
      id: "t1",
      title: "Probe",
      translation: "Übersetzung",
      sentences: [
        [
          { form: "Puella", punct: "", footnote: null },
          { form: "donum", punct: "", footnote: 1 },
          { form: "laudat", punct: ".", footnote: null },
        ],
      ],
      footnotes: [{ n: 1, learningForm: "dōnum, dōnī n.", meanings: ["Geschenk"] }],
    });
    expect(JSON.stringify(view)).not.toMatch(/nom\.sg|subjekt|"puella"/);
  });
});

describe("parseTextContent (ALE-105)", () => {
  const valid = { title: "Probe", translation: "Ü", sentences: [{ words: [{ form: "laudat", wordId: "laudare", key: "3sg", role: "praedikat", clause: 1, punct: "." }] }] };

  it("accepts a valid body and fills defaults", () => {
    const r = parseTextContent(valid);
    expect(r.ok).toBe(true);
  });

  it("rejects bad structure and enforces the limits", () => {
    const bad = (over: Record<string, unknown>) => parseTextContent({ ...valid, ...over }).ok;
    expect(bad({ title: "" })).toBe(false);
    expect(bad({ title: "x".repeat(TEXT_LIMITS.title + 1) })).toBe(false);
    expect(bad({ translation: "x".repeat(TEXT_LIMITS.translation + 1) })).toBe(false);
    expect(bad({ translation: " " })).toBe(false);
    expect(bad({ sentences: [] })).toBe(false);
    expect(bad({ sentences: Array(TEXT_LIMITS.sentences + 1).fill(valid.sentences[0]) })).toBe(false);
    expect(bad({ sentences: [{ words: Array(TEXT_LIMITS.wordsPerSentence + 1).fill(valid.sentences[0].words[0]) }] })).toBe(false);
    const wordWith = (o: Record<string, unknown>) => bad({ sentences: [{ words: [{ ...valid.sentences[0].words[0], ...o }] }] });
    expect(wordWith({ form: "" })).toBe(false);
    expect(wordWith({ form: "x".repeat(TEXT_LIMITS.form + 1) })).toBe(false);
    expect(wordWith({ key: "abl.sg" })).toBe(false);
    expect(wordWith({ role: "attribut" })).toBe(false);
    expect(wordWith({ punct: "-" })).toBe(false);
    expect(wordWith({ clause: 0 })).toBe(false);
    expect(wordWith({ wordId: 5 })).toBe(false);
    expect(wordWith({ wordId: null, key: null })).toBe(true);
  });
});
