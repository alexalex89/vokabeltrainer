import { describe, it, expect } from "vitest";
import { CLASSIFIER_VERSION, REASONS, classifyLatin, fingerprint, parseHeadword, suggestStem, type LatinVocab } from "@/lib/latin/classify";

/** ALE-99: Klassifikation mit eigenen Beispielwörtern (keine Buchliste). */
const verb = (term: string, stemForms: string | null): LatinVocab => ({ term, stemForms, genitive: null, genus: null, wordType: "verb" });
const noun = (term: string, genus: string | null, genitive: string | null = null): LatinVocab => ({ term, stemForms: null, genitive, genus, wordType: "noun" });

describe("classifyLatin – Ausschlüsse", () => {
  it("excludes other word types, multi-word expressions and proper names", () => {
    expect(classifyLatin({ term: "saepe", stemForms: null, genitive: null, genus: null, wordType: "other" })).toEqual({ status: "excluded", reason: REASONS.other });
    expect(classifyLatin(noun("aqua frīgida", "f"))).toEqual({ status: "excluded", reason: REASONS.multiWord });
    expect(classifyLatin(verb("nōn amāre", "nōn amō"))).toEqual({ status: "excluded", reason: REASONS.multiWord });
    expect(classifyLatin(noun("Corinthus, -ī", "f"))).toEqual({ status: "excluded", reason: REASONS.properName });
  });

  it("excludes verbs without learning form, with an unusable one or without infinitive", () => {
    expect(classifyLatin(verb("eunt", null))).toEqual({ status: "excluded", reason: REASONS.noLearningForm });
    expect(classifyLatin(verb("oportet", "(m. Akk.)"))).toEqual({ status: "excluded", reason: REASONS.badLearningForm });
    expect(classifyLatin(verb("oportet", "oportet"))).toEqual({ status: "excluded", reason: REASONS.noInfinitive });
  });
});

describe("classifyLatin – Verben, 1. P. Sg.", () => {
  it("-ō + -āre → a-Konjugation", () => {
    expect(classifyLatin(verb("ambulāre", "ambulō"))).toEqual({ status: "ok", paradigm: "conj-a", stem: "ambul", flags: [] });
  });
  it("-eō → e-Konjugation, auch mit überzähligem Längenzeichen", () => {
    expect(classifyLatin(verb("iacēre", "iaceō"))).toMatchObject({ paradigm: "conj-e", stem: "iac" });
    expect(classifyLatin(verb("lucēre", "lūcēō"))).toMatchObject({ paradigm: "conj-e", stem: "luc" });
  });
  it("-iō + -īre → i-Konjugation", () => {
    expect(classifyLatin(verb("dormīre", "dormiō"))).toMatchObject({ paradigm: "conj-i", stem: "dorm" });
  });
  it("-iō + -ere → kons. mit i-Erweiterung, -ō + -ere → kons.", () => {
    expect(classifyLatin(verb("facere", "faciō"))).toMatchObject({ paradigm: "conj-kons-i", stem: "fac" });
    expect(classifyLatin(verb("scrībere", "scrībō"))).toMatchObject({ paradigm: "conj-kons", stem: "scrib" });
  });
  it("-eō + -āre bleibt a-Konjugation", () => {
    expect(classifyLatin(verb("creāre", "creō"))).toMatchObject({ paradigm: "conj-a", stem: "cre" });
  });
  it("marks mismatches as unsure", () => {
    expect(classifyLatin(verb("ambulāre", "ambulō, ambulāvī"))).toMatchObject({ status: "ok" });
    expect(classifyLatin(verb("ambulāre", "dormiō"))).toEqual({ status: "unsure", reason: REASONS.formMismatch });
    expect(classifyLatin(verb("scrībēre", "scrībō"))).toEqual({ status: "unsure", reason: REASONS.longEKons });
    expect(classifyLatin(verb("ambulāre", "ambulāns"))).toEqual({ status: "unsure", reason: REASONS.unknownVerb });
  });
});

describe("classifyLatin – Verben, 3. P. Sg. (Wortschatz 1)", () => {
  it("-at → a, -et + -ēre → e (Längenzeichen dürfen abweichen), -it + -īre → i", () => {
    expect(classifyLatin(verb("ambulāre", "ambulat"))).toMatchObject({ paradigm: "conj-a", stem: "ambul" });
    expect(classifyLatin(verb("iacēre", "iacet"))).toMatchObject({ paradigm: "conj-e", stem: "iac" });
    expect(classifyLatin(verb("lūcēre", "lucet"))).toMatchObject({ paradigm: "conj-e", stem: "luc" });
    expect(classifyLatin(verb("dormīre", "dormit"))).toMatchObject({ paradigm: "conj-i", stem: "dorm" });
  });
  it("-it + -ere is unsure (kons. or kons-i)", () => {
    expect(classifyLatin(verb("scrībere", "scrībit"))).toEqual({ status: "unsure", reason: REASONS.konsOrKonsI });
  });
});

describe("classifyLatin – unregelmäßige Verben", () => {
  it("īre and compounds, ferre, velle are unsure as irregular", () => {
    expect(classifyLatin(verb("īre", "eō"))).toEqual({ status: "unsure", reason: REASONS.irregular });
    expect(classifyLatin(verb("adīre", "adeō"))).toEqual({ status: "unsure", reason: REASONS.irregular });
    expect(classifyLatin(verb("ferre", "ferō"))).toEqual({ status: "unsure", reason: REASONS.irregular });
    expect(classifyLatin(verb("velle", "volō"))).toEqual({ status: "unsure", reason: REASONS.irregular });
  });
});

describe("classifyLatin – esse und posse", () => {
  it("esse, posse and esse compounds by prefix", () => {
    expect(classifyLatin(verb("esse", "sum"))).toEqual({ status: "ok", paradigm: "esse", stem: "", flags: [] });
    expect(classifyLatin(verb("posse", "possum"))).toEqual({ status: "ok", paradigm: "posse", stem: "", flags: [] });
    expect(classifyLatin(verb("abesse", "absum"))).toMatchObject({ paradigm: "esse", stem: "ab" });
    expect(classifyLatin(verb("prōdesse", "prōsum"))).toEqual({ status: "unsure", reason: REASONS.esseCompound });
    expect(classifyLatin(verb("prōdesse", "prōdest"))).toEqual({ status: "unsure", reason: REASONS.esseCompound });
  });
  it("esse and posse with 3. P. Sg. as learning form", () => {
    expect(classifyLatin(verb("esse", "est"))).toEqual({ status: "ok", paradigm: "esse", stem: "", flags: [] });
    expect(classifyLatin(verb("abesse", "abest"))).toEqual({ status: "unsure", reason: REASONS.esseCompound });
    expect(classifyLatin(verb("posse", "potest"))).toEqual({ status: "ok", paradigm: "posse", stem: "", flags: [] });
  });
});

describe("classifyLatin – Substantive ohne Genitiv", () => {
  it("-a + f → a, -us + m → o, -um + n → o (Neutrum)", () => {
    expect(classifyLatin(noun("puella", "f"))).toEqual({ status: "ok", paradigm: "decl-a", stem: "puell", flags: [] });
    expect(classifyLatin(noun("hortus", "m"))).toEqual({ status: "ok", paradigm: "decl-o", stem: "hort", flags: [] });
    expect(classifyLatin(noun("templum", "n"))).toEqual({ status: "ok", paradigm: "decl-o", stem: "templ", flags: ["neuter"] });
  });
  it("Pluralwörter: -ae + f, -ī + m, -ēs", () => {
    expect(classifyLatin(noun("dīvitiae", "f"))).toEqual({ status: "ok", paradigm: "decl-a", stem: "diviti", flags: ["pluralOnly"] });
    expect(classifyLatin(noun("puerī", "m"))).toEqual({ status: "ok", paradigm: "decl-o", stem: "puer", flags: ["pluralOnly"] });
    expect(classifyLatin(noun("maiōrēs", "m"))).toEqual({ status: "ok", paradigm: "decl-kons", stem: "maior", flags: ["pluralOnly"] });
  });
  it("unsure: -us + n, -er, kons., -es without macron, -a + m, missing genus", () => {
    expect(classifyLatin(noun("corpus", "n"))).toEqual({ status: "unsure", reason: REASONS.usNeuter });
    expect(classifyLatin(noun("ager", "m"))).toEqual({ status: "unsure", reason: REASONS.genitiveMissing });
    expect(classifyLatin(noun("victor", "m"))).toEqual({ status: "unsure", reason: REASONS.genitiveMissing });
    expect(classifyLatin(noun("flūmen", "n"))).toEqual({ status: "unsure", reason: REASONS.genitiveMissing });
    expect(classifyLatin(noun("maiores", "m"))).toEqual({ status: "unsure", reason: REASONS.genitiveMissing });
    expect(classifyLatin(noun("agricola", "m"))).toEqual({ status: "unsure", reason: REASONS.genitiveMissing });
    expect(classifyLatin(noun("puella", null))).toEqual({ status: "unsure", reason: REASONS.genusMissing });
  });
});

describe("classifyLatin – Substantive mit Genitiv", () => {
  it("full genitive: a, o (also -er), kons. incl. neuter", () => {
    expect(classifyLatin(noun("agricola", "m", "agricolae"))).toMatchObject({ paradigm: "decl-a", stem: "agricol" });
    expect(classifyLatin(noun("ager", "m", "agrī"))).toEqual({ status: "ok", paradigm: "decl-o", stem: "agr", flags: [] });
    expect(classifyLatin(noun("puer", "m", "puerī"))).toMatchObject({ paradigm: "decl-o", stem: "puer" });
    expect(classifyLatin(noun("victor", "m", "victōris"))).toEqual({ status: "ok", paradigm: "decl-kons", stem: "victor", flags: [] });
    expect(classifyLatin(noun("flūmen", "n", "flūminis"))).toEqual({ status: "ok", paradigm: "decl-kons", stem: "flumin", flags: ["neuter"] });
    expect(classifyLatin(noun("corpus", "n", "corporis"))).toMatchObject({ paradigm: "decl-kons", stem: "corpor", flags: ["neuter"] });
  });
  it("contracted genitive (-ius, -ī)", () => {
    expect(classifyLatin(noun("gladius", "m", "gladī"))).toMatchObject({ paradigm: "decl-o", stem: "gladi" });
    expect(classifyLatin(noun("gladius", "m", "gladiī"))).toMatchObject({ paradigm: "decl-o", stem: "gladi" });
  });
  it("genitive in the term (ab Wortschatz 5) does not disturb parsing", () => {
    expect(parseHeadword("victor, victōris")).toEqual({ lemma: "victor", genitive: "victōris" });
    expect(classifyLatin(noun("victor, victōris", "m"))).toMatchObject({ paradigm: "decl-kons", stem: "victor" });
    expect(classifyLatin(noun("puella, -ae", "f"))).toMatchObject({ paradigm: "decl-a", stem: "puell" });
    expect(classifyLatin(noun("hortus, -ī", "m"))).toMatchObject({ paradigm: "decl-o", stem: "hort" });
    expect(classifyLatin(noun("templum, -ī", "n"))).toMatchObject({ paradigm: "decl-o", flags: ["neuter"] });
  });
  it("abbreviated genitives other than -ae/-ī (and -ī for -er) are unsure", () => {
    expect(classifyLatin(noun("flūmen", "n", "-inis"))).toEqual({ status: "unsure", reason: REASONS.genitiveAbbreviated });
    expect(classifyLatin(noun("ager", "m", "-rī"))).toEqual({ status: "unsure", reason: REASONS.genitiveAbbreviated });
    expect(classifyLatin(noun("ager", "m", "-ī"))).toEqual({ status: "unsure", reason: REASONS.genitiveAbbreviated });
  });
  it("Pluralwörter with genitive plural", () => {
    expect(classifyLatin(noun("dīvitiae", "f", "dīvitiārum"))).toMatchObject({ paradigm: "decl-a", flags: ["pluralOnly"] });
    expect(classifyLatin(noun("puerī", "m", "puerōrum"))).toMatchObject({ paradigm: "decl-o", stem: "puer", flags: ["pluralOnly"] });
    expect(classifyLatin(noun("arma", "n", "armōrum"))).toMatchObject({ paradigm: "decl-o", stem: "arm", flags: ["neuter", "pluralOnly"] });
    expect(classifyLatin(noun("maiōrēs", "m", "maiōrum"))).toMatchObject({ paradigm: "decl-kons", stem: "maior", flags: ["pluralOnly"] });
  });
  it("deus, deī is o-Deklination, not e-Deklination", () => {
    expect(classifyLatin(noun("deus", "m", "deī"))).toEqual({ status: "ok", paradigm: "decl-o", stem: "de", flags: [] });
  });
  it("u-Deklination with full genitive is unsure", () => {
    expect(classifyLatin(noun("exercitus", "m", "exercitūs"))).toEqual({ status: "unsure", reason: REASONS.genitiveMismatch });
  });
  it("unsure: e-Deklination, i-Stamm-Neutra, mismatching genitive, kons. without genus", () => {
    expect(classifyLatin(noun("rēs", "f", "reī"))).toEqual({ status: "unsure", reason: REASONS.eDeclension });
    expect(classifyLatin(noun("mare", "n", "maris"))).toEqual({ status: "unsure", reason: REASONS.iStem });
    expect(classifyLatin(noun("animal", "n", "animālis"))).toEqual({ status: "unsure", reason: REASONS.iStem });
    expect(classifyLatin(noun("hortus", "m", "templī"))).toEqual({ status: "unsure", reason: REASONS.genitiveMismatch });
    expect(classifyLatin(noun("puella", "f", "rosae"))).toEqual({ status: "unsure", reason: REASONS.genitiveMismatch });
    expect(classifyLatin(noun("victor", null, "victōris"))).toEqual({ status: "unsure", reason: REASONS.genusMissing });
  });
});

describe("fingerprint", () => {
  it("changes with every classified field and is stable otherwise", () => {
    const v = noun("victor", "m");
    const fp = fingerprint(v);
    expect(fingerprint({ ...v })).toBe(fp);
    for (const change of [{ term: "victrix" }, { genitive: "victōris" }, { stemForms: "x" }, { genus: "f" }, { wordType: "other" }]) {
      expect(fingerprint({ ...v, ...change })).not.toBe(fp);
    }
    expect(CLASSIFIER_VERSION).toBeGreaterThan(0);
  });
});

describe("suggestStem (ALE-101: Vorschlag beim Bestätigen)", () => {
  const verb = (term: string, stemForms: string | null = null) => ({ term, stemForms, genitive: null, genus: null, wordType: "verb" });
  const noun = (term: string, genitive: string | null = null, genus: string | null = null) => ({ term, stemForms: null, genitive, genus, wordType: "noun" });

  it("verbs: infinitive without its ending, esse compounds give the prefix", () => {
    expect(suggestStem(verb("laudāre"), "conj-a", [])).toBe("laud");
    expect(suggestStem(verb("monēre"), "conj-e", [])).toBe("mon");
    expect(suggestStem(verb("audīre"), "conj-i", [])).toBe("aud");
    expect(suggestStem(verb("legere"), "conj-kons", [])).toBe("leg");
    expect(suggestStem(verb("capere"), "conj-kons-i", [])).toBe("cap");
    expect(suggestStem(verb("adesse"), "esse", [])).toBe("ad");
    expect(suggestStem(verb("posse"), "posse", [])).toBe("");
    expect(suggestStem(verb("laudāre"), "conj-e", [])).toBeNull();
  });

  it("nouns: from a written-out genitive first, else from the headword", () => {
    expect(suggestStem(noun("rēx", "rēgis", "m"), "decl-kons", [])).toBe("reg");
    expect(suggestStem(noun("rēx", null, "m"), "decl-kons", [])).toBeNull();
    expect(suggestStem(noun("agricola", null, "m"), "decl-a", [])).toBe("agricol");
    expect(suggestStem(noun("thermae", null, "f"), "decl-a", ["pluralOnly"])).toBe("therm");
    expect(suggestStem(noun("hortus"), "decl-o", [])).toBe("hort");
    expect(suggestStem(noun("templum"), "decl-o", ["neuter"])).toBe("templ");
    expect(suggestStem(noun("ager", "agrī", "m"), "decl-o", [])).toBe("agr");
    expect(suggestStem(noun("puer", null, "m"), "decl-o", [])).toBe("puer");
    expect(suggestStem(noun("līberī", null, "m"), "decl-o", ["pluralOnly"])).toBe("liber");
    expect(suggestStem(noun("parentēs", null, "m"), "decl-kons", ["pluralOnly"])).toBe("parent");
    expect(suggestStem(noun("hortus"), "decl-a", [])).toBeNull();
  });
});
