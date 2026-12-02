import { describe, it, expect } from "vitest";
import {
  normalize,
  stripMacrons,
  gradeGerman,
  gradeExact,
  gradeEnglish,
  gradeFrench,
  gradeStemForms,
  gradeGenitive,
  gradeGenus,
  gradeCard,
  requiredFields,
} from "@/lib/grading";
import type { VocabForGrading } from "@/lib/grading";

describe("normalize", () => {
  it("lowercases, trims and collapses inner whitespace", () => {
    expect(normalize("  Der   Hund  ")).toBe("der hund");
  });
});

describe("stripMacrons", () => {
  it("removes macrons and breves", () => {
    expect(stripMacrons("laudāvī")).toBe("laudavi");
    expect(stripMacrons("ăgō")).toBe("ago");
  });
  it("keeps German umlauts", () => {
    expect(stripMacrons("Mädchen öl über")).toBe("Mädchen öl über");
  });

  it("removes precomposed macrons including ȳ and capitals", () => {
    expect(stripMacrons("āēīōūȳ ĀĒĪŌŪȲ")).toBe("aeiouy AEIOUY");
  });
});

describe("gradeGerman", () => {
  const meanings = ["loben", "preisen"];

  it("accepts any stored meaning, ignoring case and edge whitespace", () => {
    expect(gradeGerman("  Preisen ", meanings)).toMatchObject({ correct: true, typo: false });
  });

  it("rejects a wrong answer", () => {
    expect(gradeGerman("tadeln", meanings).correct).toBe(false);
  });

  it("rejects empty input", () => {
    expect(gradeGerman("   ", meanings).correct).toBe(false);
  });

  it("accepts variants with and without parenthesised parts", () => {
    const m = ["(sich) freuen"];
    expect(gradeGerman("freuen", m).correct).toBe(true);
    expect(gradeGerman("sich freuen", m).correct).toBe(true);
    expect(gradeGerman("(sich) freuen", m).correct).toBe(true);
  });

  it("accepts one typo for words with at least 5 characters and shows the correct spelling", () => {
    const r = gradeGerman("preisne", meanings); // transposition
    expect(r).toMatchObject({ correct: true, typo: true, expected: "preisen" });
    expect(gradeGerman("lobem", meanings)).toMatchObject({ correct: true, typo: true, expected: "loben" });
  });

  it("does not accept a typo in short words", () => {
    expect(gradeGerman("hunt", ["Hund"]).correct).toBe(false);
  });

  it("does not accept two typos", () => {
    expect(gradeGerman("prisne", meanings).correct).toBe(false);
  });

  it("keeps umlauts distinct from plain vowels in short words", () => {
    expect(gradeGerman("ol", ["Öl"]).correct).toBe(false);
  });
});

describe("gradeExact", () => {
  it("ignores case, edge whitespace and (optionally) macrons", () => {
    expect(gradeExact(" Servi ", "servī", { macrons: true }).correct).toBe(true);
  });

  it("is strict about spelling", () => {
    expect(gradeExact("servo", "servī", { macrons: true }).correct).toBe(false);
  });

  it("accepts any alternative separated by / or ;", () => {
    expect(gradeExact("were", "was/were").correct).toBe(true);
    expect(gradeExact("was", "was / were").correct).toBe(true);
    expect(gradeExact("learned", "learnt; learned").correct).toBe(true);
    expect(gradeExact("learn", "learnt/learned").correct).toBe(false);
  });

  it("reports the expected value", () => {
    expect(gradeExact("x", "was/were").expected).toBe("was/were");
  });
});

describe("gradeEnglish", () => {
  it("makes a leading 'to ' optional on both sides", () => {
    expect(gradeEnglish("go", "to go").correct).toBe(true);
    expect(gradeEnglish("to go", "go").correct).toBe(true);
    expect(gradeEnglish("to go", "to go").correct).toBe(true);
  });

  it("accepts alternatives", () => {
    expect(gradeEnglish("big", "big/large").correct).toBe(true);
  });

  it("does not tolerate typos", () => {
    expect(gradeEnglish("freind", "friend").correct).toBe(false);
  });
});

describe("gradeStemForms", () => {
  const term = "laudāre";
  const forms = "laudō, laudāvī, laudātum";

  it("accepts all forms in order, macrons ignored", () => {
    expect(gradeStemForms("laudo, laudavi, laudatum", forms, term).correct).toBe(true);
  });

  it("tolerates missing spaces after commas", () => {
    expect(gradeStemForms("laudo,laudavi,laudatum", forms, term).correct).toBe(true);
  });

  it("tolerates the displayed term as an additional first form", () => {
    expect(gradeStemForms("laudare, laudo, laudavi, laudatum", forms, term).correct).toBe(true);
  });

  it("rejects wrong order or missing forms", () => {
    expect(gradeStemForms("laudavi, laudo, laudatum", forms, term).correct).toBe(false);
    expect(gradeStemForms("laudo, laudavi", forms, term).correct).toBe(false);
  });

  it("rejects a misspelled form", () => {
    expect(gradeStemForms("laudo, laudavi, laudatus", forms, term).correct).toBe(false);
  });

  it("grades only the stored forms (ALE-86: monēre with only „moneō“ in the book)", () => {
    expect(gradeStemForms("moneo", "moneō", "monēre").correct).toBe(true);
    expect(gradeStemForms("moneō", "moneō", "monēre").correct).toBe(true);
    expect(gradeStemForms("MONEO", "moneō", "monēre").correct).toBe(true);
    expect(gradeStemForms("monere, moneo", "moneō", "monēre").correct).toBe(true);
    expect(gradeStemForms("moneo, monui, monitum", "moneō", "monēre").correct).toBe(false);
  });

  it("lets the learner omit placeholder forms", () => {
    const f = "sum, fuī, –";
    expect(gradeStemForms("sum, fui", f, "esse").correct).toBe(true);
    expect(gradeStemForms("sum, fui, -", f, "esse").correct).toBe(true);
    expect(gradeStemForms("sum, fui, x", f, "esse").correct).toBe(false);
  });
});

describe("gradeGenitive", () => {
  it("accepts the full genitive, macrons ignored", () => {
    expect(gradeGenitive("servi", "servī", "servus").correct).toBe(true);
  });

  it("accepts abbreviated stored genitives when the input shares the stem and ending", () => {
    expect(gradeGenitive("servi", "-ī", "servus").correct).toBe(true);
    expect(gradeGenitive("-i", "-ī", "servus").correct).toBe(true);
    expect(gradeGenitive("amicae", "-ae", "amīca").correct).toBe(true);
  });

  it("rejects a different word with the right ending", () => {
    expect(gradeGenitive("lupi", "-ī", "servus").correct).toBe(false);
    expect(gradeGenitive("seri", "-ī", "servus").correct).toBe(false);
  });

  it("handles short third-declension terms", () => {
    expect(gradeGenitive("regis", "-gis", "rēx").correct).toBe(true);
    expect(gradeGenitive("corporis", "-oris", "corpus").correct).toBe(true);
  });

  it("rejects just the ending without dash", () => {
    expect(gradeGenitive("i", "-ī", "servus").correct).toBe(false);
  });

  it("rejects a wrong full genitive", () => {
    expect(gradeGenitive("servo", "servī", "servus").correct).toBe(false);
  });
});

describe("gradeGenus", () => {
  it("accepts letter or full word variants", () => {
    expect(gradeGenus("m", "m").correct).toBe(true);
    expect(gradeGenus("m.", "m").correct).toBe(true);
    expect(gradeGenus("Maskulinum", "m").correct).toBe(true);
    expect(gradeGenus("femininum", "f").correct).toBe(true);
    expect(gradeGenus("neutrum", "n").correct).toBe(true);
  });

  it("rejects wrong genus and empty input", () => {
    expect(gradeGenus("f", "m").correct).toBe(false);
    expect(gradeGenus("", "m").correct).toBe(false);
  });
});

function vocab(partial: Partial<VocabForGrading>): VocabForGrading {
  return {
    term: "",
    meanings: [],
    wordType: "other",
    stemForms: null,
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    ...partial,
  };
}

describe("requiredFields", () => {
  it("Latin verb with stem forms asks meaning and stem forms", () => {
    expect(requiredFields(vocab({ wordType: "verb", stemForms: "a, b" }), "latein")).toEqual(["meaning", "stemForms"]);
  });
  it("Latin verb without stored stem forms asks only meaning", () => {
    expect(requiredFields(vocab({ wordType: "verb" }), "latein")).toEqual(["meaning"]);
  });
  it("Latin noun asks meaning, genitive and genus", () => {
    expect(requiredFields(vocab({ wordType: "noun", genitive: "-ī", genus: "m" }), "latein")).toEqual([
      "meaning",
      "genitive",
      "genus",
    ]);
  });
  it("English regular word asks only the term", () => {
    expect(requiredFields(vocab({ wordType: "verb" }), "englisch")).toEqual(["term"]);
  });
  it("English irregular verb asks term, simple past and past participle", () => {
    expect(
      requiredFields(vocab({ wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone" }), "englisch"),
    ).toEqual(["term", "simplePast", "pastParticiple"]);
  });
});

describe("gradeCard", () => {
  const noun = vocab({ term: "servus", meanings: ["Sklave", "Diener"], wordType: "noun", genitive: "-ī", genus: "m" });

  it("is correct only if all required fields are correct", () => {
    const ok = gradeCard(noun, "latein", { meaning: "diener", genitive: "servi", genus: "m" });
    expect(ok.correct).toBe(true);
    expect(ok.fields.map((f) => f.name)).toEqual(["meaning", "genitive", "genus"]);

    const bad = gradeCard(noun, "latein", { meaning: "diener", genitive: "servi", genus: "f" });
    expect(bad.correct).toBe(false);
    expect(bad.fields.find((f) => f.name === "genus")).toMatchObject({ correct: false, expected: "m" });
  });

  it("accepts monēre with only the first stem form stored (ALE-86)", () => {
    const v = vocab({ term: "monēre", meanings: ["(er)mahnen", "erinnern"], wordType: "verb", stemForms: "moneō" });
    const r = gradeCard(v, "latein", { meaning: "mahnen", stemForms: "moneo" });
    expect(r.correct).toBe(true);
    expect(r.fields.find((f) => f.name === "stemForms")).toMatchObject({ correct: true, expected: "moneō" });
  });

  it("accepts ōrātor with genus only and no genitive stored (ALE-86)", () => {
    const v = vocab({ term: "ōrātor", meanings: ["der Redner"], wordType: "noun", genitive: null, genus: "m" });
    const r = gradeCard(v, "latein", { meaning: "der Redner", genus: "m" });
    expect(r.correct).toBe(true);
    expect(r.fields.map((f) => f.name)).toEqual(["meaning", "genus"]);
  });

  it("treats missing answers as wrong", () => {
    expect(gradeCard(noun, "latein", { meaning: "Sklave" }).correct).toBe(false);
  });

  it("grades English irregular verbs", () => {
    const go = vocab({ term: "to go", meanings: ["gehen"], wordType: "verb", irregular: true, simplePast: "went", pastParticiple: "gone" });
    expect(gradeCard(go, "englisch", { term: "go", simplePast: "went", pastParticiple: "gone" }).correct).toBe(true);
    expect(gradeCard(go, "englisch", { term: "go", simplePast: "goed", pastParticiple: "gone" }).correct).toBe(false);
  });

  it("marks a German typo in the result", () => {
    const v = vocab({ term: "laudāre", meanings: ["loben", "preisen"], wordType: "verb", stemForms: "laudō, laudāvī, laudātum" });
    const r = gradeCard(v, "latein", { meaning: "preisne", stemForms: "laudo, laudavi, laudatum" });
    expect(r.correct).toBe(true);
    expect(r.fields[0]).toMatchObject({ name: "meaning", typo: true, expected: "preisen" });
  });
});

describe("French (ALE-97)", () => {
  const fr = (over: Partial<VocabForGrading> = {}): VocabForGrading => ({
    term: "la maison",
    meanings: ["das Haus"],
    wordType: "noun",
    stemForms: null,
    genitive: null,
    genus: null,
    irregular: false,
    simplePast: null,
    pastParticiple: null,
    ...over,
  });

  it("German is shown, French is typed; case and outer spaces do not matter", () => {
    expect(requiredFields(fr(), "franzoesisch")).toEqual(["term"]);
    expect(gradeFrench("  La Maison ", "la maison").correct).toBe(true);
    expect(gradeFrench("maison", "la maison").correct).toBe(false);
    expect(gradeFrench("", "la maison").correct).toBe(false);
  });

  it("accents count", () => {
    expect(gradeFrench("l'ecole", "l'école").correct).toBe(false);
    expect(gradeFrench("l'école", "l'école").correct).toBe(true);
    expect(gradeFrench("ou", "où").correct).toBe(false);
    expect(gradeFrench("garcon", "garçon").correct).toBe(false);
  });

  it("decomposed accents and typographic apostrophes are accepted", () => {
    expect(gradeFrench("l’école", "l'école").correct).toBe(true);
    expect(gradeFrench("l'école", "l’école").correct).toBe(true);
    expect(gradeFrench("aujourdʼhui", "aujourd'hui").correct).toBe(true);
  });

  it("the ligatures œ/æ may be typed as oe/ae, accents still count", () => {
    expect(gradeFrench("la soeur", "la sœur").correct).toBe(true);
    expect(gradeFrench("le Cœur", "le coeur").correct).toBe(true);
    expect(gradeFrench("la soeur", "la sœur").expected).toBe("la sœur");
    expect(gradeFrench("un oeuf", "un œuf").correct).toBe(true);
    expect(gradeFrench("l'oeuvre", "l'œuvre").correct).toBe(true);
    expect(gradeFrench("leve", "lève").correct).toBe(false);
  });

  it("one of several alternatives is enough", () => {
    expect(gradeFrench("le vélo", "le vélo / la bicyclette").correct).toBe(true);
    expect(gradeFrench("la bicyclette", "le vélo; la bicyclette").correct).toBe(true);
  });

  it("asks the genus of nouns only when stored, and grades it like Latin", () => {
    const v = fr({ term: "l'école", genus: "f" });
    expect(requiredFields(v, "franzoesisch")).toEqual(["term", "genus"]);
    expect(requiredFields(fr({ wordType: "other", genus: "f" }), "franzoesisch")).toEqual(["term"]);
    expect(gradeCard(v, "franzoesisch", { term: "l’école", genus: "f" }).correct).toBe(true);
    expect(gradeCard(v, "franzoesisch", { term: "l'école", genus: "m" }).correct).toBe(false);
  });

  it("English-only fields are never asked in French", () => {
    expect(requiredFields(fr({ wordType: "verb", term: "aller", irregular: true, simplePast: "x", pastParticiple: "allé" }), "franzoesisch")).toEqual(["term"]);
  });
});
