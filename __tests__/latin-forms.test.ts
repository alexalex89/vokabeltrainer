import { describe, it, expect } from "vitest";
import { SPRINT_FEATURES, analyze, describe as label, formTable, generate, type FeatureKey, type Lexeme } from "@/lib/latin/forms";

/** ALE-99: Generator und analyze, mit eigenen Beispielwörtern. Formen ohne Längenzeichen. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = [], vocabId = lemma): Lexeme => ({ vocabId, paradigm, stem, lemma, flags });
const forms = (l: Lexeme) => generate(l).map((f) => f.form);
const keys = (l: Lexeme) => generate(l).map((f) => f.key);

describe("generate – Präsens Aktiv", () => {
  it("a-, e-, i-, kons. und kons. mit i-Erweiterung", () => {
    expect(forms(lex("conj-a", "ambul", "ambulare"))).toEqual(["ambulo", "ambulas", "ambulat", "ambulamus", "ambulatis", "ambulant"]);
    expect(forms(lex("conj-e", "iac", "iacere"))).toEqual(["iaceo", "iaces", "iacet", "iacemus", "iacetis", "iacent"]);
    expect(forms(lex("conj-i", "dorm", "dormire"))).toEqual(["dormio", "dormis", "dormit", "dormimus", "dormitis", "dormiunt"]);
    expect(forms(lex("conj-kons", "scrib", "scribere"))).toEqual(["scribo", "scribis", "scribit", "scribimus", "scribitis", "scribunt"]);
    expect(forms(lex("conj-kons-i", "fac", "facere"))).toEqual(["facio", "facis", "facit", "facimus", "facitis", "faciunt"]);
    expect(keys(lex("conj-a", "ambul", "ambulare"))).toEqual(["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"]);
  });

  it("esse, posse und Komposita (Präfixregel)", () => {
    expect(forms(lex("esse", "", "esse"))).toEqual(["sum", "es", "est", "sumus", "estis", "sunt"]);
    expect(forms(lex("posse", "", "posse"))).toEqual(["possum", "potes", "potest", "possumus", "potestis", "possunt"]);
    expect(forms(lex("esse", "ab", "abesse"))).toEqual(["absum", "abes", "abest", "absumus", "abestis", "absunt"]);
  });
});

describe("generate – Nom./Akk./Dat.", () => {
  it("a-Deklination", () => {
    expect(forms(lex("decl-a", "puell", "puella"))).toEqual(["puella", "puellam", "puellae", "puellae", "puellas", "puellis"]);
  });
  it("o-Deklination m. (auch -er) und n.", () => {
    expect(forms(lex("decl-o", "hort", "hortus"))).toEqual(["hortus", "hortum", "horto", "horti", "hortos", "hortis"]);
    expect(forms(lex("decl-o", "agr", "ager"))).toEqual(["ager", "agrum", "agro", "agri", "agros", "agris"]);
    expect(forms(lex("decl-o", "templ", "templum", ["neuter"]))).toEqual(["templum", "templum", "templo", "templa", "templa", "templis"]);
  });
  it("kons. Deklination m./f. und n.", () => {
    expect(forms(lex("decl-kons", "victor", "victor"))).toEqual(["victor", "victorem", "victori", "victores", "victores", "victoribus"]);
    expect(forms(lex("decl-kons", "flumin", "flumen", ["neuter"]))).toEqual(["flumen", "flumen", "flumini", "flumina", "flumina", "fluminibus"]);
  });
  it("Pluralwörter nur im Plural", () => {
    const divitiae = lex("decl-a", "diviti", "divitiae", ["pluralOnly"]);
    expect(generate(divitiae)).toEqual([
      { key: "nom.pl", form: "divitiae" },
      { key: "akk.pl", form: "divitias" },
      { key: "dat.pl", form: "divitiis" },
    ]);
    expect(forms(lex("decl-o", "puer", "pueri", ["pluralOnly"]))).toEqual(["pueri", "pueros", "pueris"]);
    expect(forms(lex("decl-kons", "maior", "maiores", ["pluralOnly"]))).toEqual(["maiores", "maiores", "maioribus"]);
  });
});

describe("analyze", () => {
  const domina = lex("decl-a", "domin", "domina", [], "a");
  const dominus = lex("decl-o", "domin", "dominus", [], "o");
  const verbum = lex("decl-o", "verb", "verbum", ["neuter"]);
  const orator = lex("decl-kons", "orator", "orator");
  const keysOf = (form: string, l: Lexeme[], unlocked?: ReadonlySet<FeatureKey>) => analyze(form, l, unlocked).map((a) => a.key);

  it("finds every reading of the typical traps", () => {
    expect(keysOf("dominae", [domina])).toEqual(["dat.sg", "nom.pl"]);
    expect(analyze("dominīs", [domina, dominus])).toEqual([
      { vocabId: "a", paradigm: "decl-a", key: "dat.pl" },
      { vocabId: "o", paradigm: "decl-o", key: "dat.pl" },
    ]);
    expect(keysOf("verba", [verbum])).toEqual(["nom.pl", "akk.pl"]);
    expect(keysOf("ōrātōrēs", [orator])).toEqual(["nom.pl", "akk.pl"]);
    expect(keysOf("templum", [lex("decl-o", "templ", "templum", ["neuter"])])).toEqual(["nom.sg", "akk.sg"]);
  });

  it("ignores macrons, case and surrounding spaces; unknown forms give nothing", () => {
    expect(keysOf("  Dominō ", [dominus])).toEqual(["dat.sg"]);
    expect(keysOf("dominorum", [dominus])).toEqual([]);
    expect(keysOf("", [dominus])).toEqual([]);
  });

  it("filters by unlocked features", () => {
    expect(keysOf("dominae", [domina], new Set<FeatureKey>(["nom.pl"]))).toEqual(["nom.pl"]);
    expect([...SPRINT_FEATURES]).toHaveLength(12);
  });
});

describe("labels and table", () => {
  it("describes features in German school notation", () => {
    expect(label("1sg")).toBe("1. Pers. Sg.");
    expect(label("3pl")).toBe("3. Pers. Pl.");
    expect(label("dat.pl")).toBe("Dat. Pl.");
    expect(label("akk.sg")).toBe("Akk. Sg.");
  });
  it("formTable lists every generated form", () => {
    expect(formTable(lex("esse", "", "esse"))[5]).toEqual({ key: "3pl", label: "3. Pers. Pl.", form: "sunt" });
  });
});
