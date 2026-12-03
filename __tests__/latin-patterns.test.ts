import { describe, it, expect } from "vitest";
import { lessonNews, lessonPatternTables, patternTables, splitForm, type PatternTable } from "@/lib/latin/patterns";
import { ALL_UNLOCKED, unlockedFrom } from "@/lib/latin/skills";
import type { Lexeme } from "@/lib/latin/forms";

/** ALE-102: Mustertabellen an festen Beispielwörtern und „neu in Lektion X“. */

/** Zeilen als „Stamm|Endung“, ungeteilte Formen ohne Strich. */
const shown = (t: PatternTable) => t.rows.map((r) => (r.ending ? `${r.stem}|${r.ending}` : r.stem));
const byId = (tables: PatternTable[], id: string) => tables.find((t) => t.id === id)!;
const lessons = (...lists: string[][]) => lists.map((skills) => ({ skills }));

describe("patternTables: Formen aus dem Generator, Stamm|Endung", () => {
  const all = patternTables(ALL_UNLOCKED);

  it.each([
    ["pattern:amica", "decl-a", ["amic|a", "amic|am", "amic|ae", "amic|ae", "amic|as", "amic|is"]],
    ["pattern:hortus", "decl-o", ["hort|us", "hort|um", "hort|o", "hort|i", "hort|os", "hort|is"]],
    ["pattern:templum", "decl-o", ["templ|um", "templ|um", "templ|o", "templ|a", "templ|a", "templ|is"]],
    // Nom. Sg. aus dem Lemma: victor ist Stamm und Form zugleich, corpus beginnt nicht mit corpor
    ["pattern:victor", "decl-kons", ["victor", "victor|em", "victor|i", "victor|es", "victor|es", "victor|ibus"]],
    ["pattern:corpus", "decl-kons", ["corpus", "corpus", "corpor|i", "corpor|a", "corpor|a", "corpor|ibus"]],
    ["pattern:vocare", "conj-a", ["voc|o", "voc|as", "voc|at", "voc|amus", "voc|atis", "voc|ant"]],
    ["pattern:monere", "conj-e", ["mon|eo", "mon|es", "mon|et", "mon|emus", "mon|etis", "mon|ent"]],
    ["pattern:audire", "conj-i", ["aud|io", "aud|is", "aud|it", "aud|imus", "aud|itis", "aud|iunt"]],
    ["pattern:legere", "conj-kons", ["leg|o", "leg|is", "leg|it", "leg|imus", "leg|itis", "leg|unt"]],
    ["pattern:capere", "conj-kons-i", ["cap|io", "cap|is", "cap|it", "cap|imus", "cap|itis", "cap|iunt"]],
    ["pattern:esse", "esse", ["sum", "es", "est", "sumus", "estis", "sunt"]],
    ["pattern:posse", "posse", ["possum", "potes", "potest", "possumus", "potestis", "possunt"]],
  ])("%s (%s)", (id, paradigm, rows) => {
    const t = byId(all, id);
    expect(t.paradigm).toBe(paradigm);
    expect(shown(t)).toEqual(rows);
    expect(t.isNew).toBe(false);
    expect(t.rows.every((r) => !r.isNew)).toBe(true);
  });

  it("has one table per paradigm plus the neuter tables, nouns first, with own German meanings", () => {
    expect(all.map((t) => t.label)).toEqual([
      "a-Deklination",
      "o-Deklination",
      "o-Deklination (Neutrum)",
      "konsonantische Deklination",
      "konsonantische Deklination (Neutrum)",
      "a-Konjugation",
      "e-Konjugation",
      "i-Konjugation",
      "konsonantische Konjugation",
      "konsonantische Konjugation mit i-Erweiterung",
      "esse (unregelmäßig)",
      "posse (unregelmäßig)",
    ]);
    expect(all.every((t) => t.meaning.length > 0)).toBe(true);
    expect(all.filter((t) => t.irregular).map((t) => t.paradigm)).toEqual(["esse", "posse"]);
  });

  it("splitForm never leaves an empty stem or ending", () => {
    const lex: Lexeme = { vocabId: "x", paradigm: "decl-kons", stem: "victor", flags: [], lemma: "victor" };
    expect(splitForm(lex, "victor")).toEqual({ stem: "victor", ending: "" });
    expect(splitForm(lex, "victorem")).toEqual({ stem: "victor", ending: "em" });
    expect(splitForm({ ...lex, paradigm: "esse", stem: "ad" }, "adsum")).toEqual({ stem: "adsum", ending: "" });
  });
});

describe("patternTables: nur freigeschaltete Merkmale und Paradigmen", () => {
  it.each([
    [[["subst.nom", "subst.dekl-a"]], { "pattern:amica": ["amic|a", "amic|ae"] }],
    // esse/posse immer mit allen sechs Personen, regelmäßige Verben bleiben gesperrt
    [[["verb.esse-posse"]], { "pattern:esse": ["sum", "es", "est", "sumus", "estis", "sunt"], "pattern:posse": ["possum", "potes", "potest", "possumus", "potestis", "possunt"] }],
    // Deklination ohne Kasus: keine Zeile, also keine Tabelle
    [[["subst.dekl-a"]], {}],
    // Person ohne Konjugation: Rückfall auf alle regelmäßigen Konjugationen, nur 3. Person
    [[["verb.3p"]], { "pattern:vocare": ["voc|at", "voc|ant"], "pattern:monere": ["mon|et", "mon|ent"], "pattern:audire": ["aud|it", "aud|iunt"], "pattern:legere": ["leg|it", "leg|unt"], "pattern:capere": ["cap|it", "cap|iunt"] }],
  ])("lessons %j", (lists, expected) => {
    const tables = patternTables(unlockedFrom(lessons(...lists)));
    expect(Object.fromEntries(tables.map((t) => [t.id, shown(t)]))).toEqual(expected);
  });
});

describe("lessonNews: neu in Lektion X aus den berechneten Freischaltungen", () => {
  /** Neue Zeilen je Paradigma als sortierte Listen. */
  const rowsOf = (n: ReturnType<typeof lessonNews>) => Object.fromEntries([...n.rows].map(([p, keys]) => [p, [...keys]]));
  const DAT = ["dat.sg", "dat.pl"];
  const NOUNS = ["nom.sg", "akk.sg", "dat.sg", "nom.pl", "akk.pl", "dat.pl"];
  const P3 = ["3sg", "3pl"];

  it.each([
    {
      name: "first lesson: everything it brings is new (not unlockedFrom([]), which is all)",
      earlier: [],
      lesson: ["subst.nom-akk", "subst.dekl-a"],
      paradigms: ["decl-a"],
      rows: { "decl-a": ["nom.sg", "akk.sg", "nom.pl", "akk.pl"] },
      skills: ["subst.nom", "subst.akk", "subst.dekl-a"],
    },
    {
      name: "all declensions earlier, then only subst.dat: only the dative rows",
      earlier: [["subst.nom-akk", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons"]],
      lesson: ["subst.dat"],
      paradigms: [],
      rows: { "decl-a": DAT, "decl-o": DAT, "decl-kons": DAT },
      skills: ["subst.dat"],
    },
    {
      name: "only the a-declension earlier, then only subst.dat: the fallback brings o- and kons. declension",
      earlier: [["subst.nom-akk", "subst.dekl-a"]],
      lesson: ["subst.dat"],
      paradigms: ["decl-o", "decl-kons"],
      rows: { "decl-a": DAT, "decl-o": NOUNS, "decl-kons": NOUNS },
      skills: ["subst.dat", "subst.dekl-o", "subst.dekl-kons"],
    },
    {
      name: "esse/posse earlier, then verb.3p: esse/posse rows are not new, the regular conjugations are",
      earlier: [["verb.esse-posse"]],
      lesson: ["verb.3p"],
      paradigms: ["conj-a", "conj-e", "conj-i", "conj-kons", "conj-kons-i"],
      rows: { "conj-a": P3, "conj-e": P3, "conj-i": P3, "conj-kons": P3, "conj-kons-i": P3 },
      skills: ["verb.3p", "verb.konj-a", "verb.konj-e", "verb.konj-i", "verb.konj-kons", "verb.konj-kons-i"],
    },
    {
      name: "everything already covered: nothing new",
      earlier: [["subst.nom-akk"], ["subst.dekl-a"]],
      lesson: ["subst.nom", "subst.dekl-a"],
      paradigms: [],
      rows: {},
      skills: [],
    },
    {
      name: "verbs earlier, then only subst.dat: no verb rows (featuresForParadigm mixes verb and noun keys)",
      earlier: [["verb.praesens", "verb.konj-a"]],
      lesson: ["subst.dat"],
      paradigms: ["decl-a", "decl-o", "decl-kons"],
      rows: { "decl-a": DAT, "decl-o": DAT, "decl-kons": DAT },
      skills: ["subst.dat", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons"],
    },
    {
      name: "nouns earlier, then only verb.3p: no noun rows",
      earlier: [["subst.nom-akk", "subst.dekl-a"]],
      lesson: ["verb.3p"],
      paradigms: ["conj-a", "conj-e", "conj-i", "conj-kons", "conj-kons-i"],
      rows: { "conj-a": P3, "conj-e": P3, "conj-i": P3, "conj-kons": P3, "conj-kons-i": P3 },
      skills: ["verb.3p", "verb.konj-a", "verb.konj-e", "verb.konj-i", "verb.konj-kons", "verb.konj-kons-i"],
    },
  ])("$name", ({ earlier, lesson, paradigms, rows, skills }) => {
    const n = lessonNews(lessons(...earlier), { skills: lesson });
    expect([...n.paradigms]).toEqual(paradigms);
    expect(rowsOf(n)).toEqual(rows);
    expect(n.skills).toEqual(skills);
  });

  it("ALE-103: a sentence skill is new where it first becomes usable (ticked and its case free)", () => {
    const l1 = ["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat", "satz.dat-objekt"];
    expect(lessonNews([], { skills: l1 }).skills).toEqual(["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat"]);
    // Dativ-Objekt schon in L1 angehakt, der Dativ kommt erst in L4: dort ist die Regel neu
    expect(lessonNews(lessons(l1), { skills: ["subst.dat", "subst.dekl-a"] }).skills).toEqual(["subst.dat", "satz.dat-objekt"]);
    // eine Lektion nur mit einer Satz-Fertigkeit
    expect(lessonNews(lessons(l1), { skills: ["subst.akk", "subst.dekl-a", "satz.akk-objekt"] }).skills).toEqual(["subst.akk", "satz.akk-objekt"]);
  });

  it("lesson tables: the dative lesson marks only the dative rows, no table is new as a whole", () => {
    const history = lessons(["subst.nom-akk", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons"], ["subst.dat"]);
    const tables = lessonPatternTables(lessonNews(history.slice(0, 1), history[1]), unlockedFrom(history));
    expect(tables.map((t) => t.id)).toEqual(["pattern:amica", "pattern:hortus", "pattern:templum", "pattern:victor", "pattern:corpus"]);
    for (const t of tables) {
      expect(t.isNew).toBe(false);
      expect(t.rows.filter((r) => r.isNew).map((r) => r.key)).toEqual(["dat.sg", "dat.pl"]);
      expect(t.rows).toHaveLength(6);
    }
  });

  it("lesson tables: a new declension is new as a whole; verb tables stay off the page", () => {
    const history = lessons(["verb.praesens", "verb.konj-a", "subst.nom-akk", "subst.dekl-a"], ["subst.dekl-o"]);
    const tables = lessonPatternTables(lessonNews(history.slice(0, 1), history[1]), unlockedFrom(history));
    expect(tables.map((t) => [t.id, t.isNew])).toEqual([
      ["pattern:hortus", true],
      ["pattern:templum", true],
    ]);
    expect(tables.every((t) => t.rows.every((r) => r.isNew))).toBe(true);
  });

  it("lesson tables show only what the learner has unlocked", () => {
    // Grenzfall: der Lernende sieht weniger als bis Lektion X (z. B. gesperrte Zwischenlektion) – nie mehr als freigeschaltet
    const news = lessonNews([], { skills: ["subst.nom-akk", "subst.dat", "subst.dekl-a"] });
    const tables = lessonPatternTables(news, unlockedFrom(lessons(["subst.nom", "subst.dekl-a"])));
    expect(tables.map((t) => t.id)).toEqual(["pattern:amica"]);
    expect(tables[0].rows.map((r) => r.key)).toEqual(["nom.sg", "nom.pl"]);
  });
});
