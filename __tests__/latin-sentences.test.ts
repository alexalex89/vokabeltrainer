import { describe, it, expect } from "vitest";
import { ALL_FEATURES, analyze, formOf, isVerbParadigm, type Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, featuresFor, unlockedFrom, type Unlocked } from "@/lib/latin/skills";
import type { TaskEntry } from "@/lib/latin/tasks";
import {
  SENTENCE_EXERCISES,
  availableExercises,
  buildSentence,
  buildSentenceTasks,
  checkSentence,
  gradeSentence,
  parseSentence,
  rolesFor,
  sentenceSkills,
  type Reading,
  type SentenceExercise,
  type SentenceWord,
  type Token,
} from "@/lib/latin/sentences";

/** ALE-103: Mustersätze, mit eigenen Beispielwörtern und festem Zufall. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });
const entry = (l: Lexeme): TaskEntry => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: ["x"] } });
const lessons = (...lists: string[][]) => unlockedFrom(lists.map((skills) => ({ skills })));

const amica = lex("decl-a", "amic", "amica");
const hortus = lex("decl-o", "hort", "hortus");
const templum = lex("decl-o", "templ", "templum", ["neuter"]);
const victor = lex("decl-kons", "victor", "victor");
const divitiae = lex("decl-a", "diviti", "divitiae", ["pluralOnly"]);
const ridere = lex("conj-e", "rid", "ridere");
const ambulare = lex("conj-a", "ambul", "ambulare");
const legere = lex("conj-kons", "leg", "legere");
const esse = lex("esse", "", "esse");
const adesse = lex("esse", "ad", "adesse");
const posse = lex("posse", "", "posse");
const WORDS = [amica, hortus, templum, victor, divitiae, ridere, ambulare, legere, esse, adesse, posse];
const ENTRIES = WORDS.map(entry);
const BY_ID = new Map(WORDS.map((l) => [l.vocabId, l]));

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const tokensOf = (words: readonly SentenceWord[]): Token[] => words.map((w) => ({ lex: BY_ID.get(w.vocabId)!, form: w.form }));
const tok = (l: Lexeme, key: Parameters<typeof formOf>[1]): Token => ({ lex: l, form: formOf(l, key)! });

const L1 = ["subst.nom", "subst.dekl-a", "subst.dekl-o", "verb.3p", "verb.konj-a", "verb.konj-e", "satz.subjekt-praedikat"];
const L2 = ["subst.akk", "subst.dekl-a", "subst.dekl-o", "verb.1-2p", "verb.konj-a", "verb.konj-e", "satz.akk-objekt"];
const L3 = ["subst.dekl-kons", "verb.konj-kons"];
const L4 = ["subst.dat", "subst.dekl-a", "subst.dekl-o", "subst.dekl-kons", "verb.esse-posse", "satz.dat-objekt"];

/** Prüft einen Satz unabhängig vom Parser: Kongruenz, Kasus der Objekte, esse/posse, nur freie Formen. */
function assertGrammatical(words: readonly SentenceWord[], unlocked: Unlocked) {
  const tokens = tokensOf(words);
  const parses = parseSentence(tokens, unlocked);
  expect(parses).toHaveLength(1);
  const parse = parses[0];
  const verbAt = tokens.findIndex((t) => isVerbParadigm(t.lex.paradigm));
  const subjectAt = parse.findIndex((p) => p.role === "subjekt");
  expect(parse[verbAt].role).toBe("praedikat");
  expect(["3sg", "3pl"]).toContain(parse[verbAt].key);
  expect(parse[subjectAt].key.startsWith("nom.")).toBe(true);
  expect(parse[verbAt].key.slice(1)).toBe(parse[subjectAt].key.split(".")[1]);
  for (const p of parse) {
    if (p.role === "akk-objekt") expect(p.key.startsWith("akk.")).toBe(true);
    if (p.role === "dat-objekt") expect(p.key.startsWith("dat.")).toBe(true);
  }
  expect(tokens[verbAt].lex.paradigm).not.toBe("posse");
  if (tokens[verbAt].lex.paradigm === "esse") expect(parse.every((p) => p.role === "subjekt" || p.role === "praedikat")).toBe(true);
  // jede Form ist eine freie Form ihres Wortes; jedes Wort nur einmal
  for (const t of tokens) expect(analyze(t.form, [t.lex], featuresFor(t.lex, unlocked)).length).toBeGreaterThan(0);
  expect(new Set(words.map((w) => w.vocabId)).size).toBe(words.length);
  // nur freie Rollen
  for (const p of parse) expect(rolesFor(unlocked)).toContain(p.role);
  return parse;
}

describe("availableExercises", () => {
  it("nothing before a sentence skill is ticked; everything in the transition", () => {
    expect(availableExercises(lessons(["subst.nom", "subst.dekl-a", "verb.3p"]))).toEqual([]);
    expect(availableExercises(ALL_UNLOCKED)).toEqual([...SENTENCE_EXERCISES]);
  });

  it("follows the ticked skills and needs their forms", () => {
    expect(availableExercises(lessons(L1))).toEqual(["praedikat", "satzglieder"]);
    expect(availableExercises(lessons(L1, L2))).toEqual(["praedikat", "akkusativ", "satzglieder"]);
    expect(availableExercises(lessons(L1, L2, L3, L4))).toEqual([...SENTENCE_EXERCISES]);
    // Dativ-Objekt angehakt, aber Dativ noch nicht frei
    expect(availableExercises(lessons(L1, ["satz.dat-objekt"]))).toEqual(["praedikat", "satzglieder"]);
    // Subjekt/Prädikat angehakt, aber kein Verb frei
    expect(availableExercises(lessons(["subst.nom", "satz.subjekt-praedikat"]))).toEqual([]);
  });
});

describe("buildSentence – jeder Satz ist korrekt und eindeutig", () => {
  const stages: [string, Unlocked][] = [
    ["L1", lessons(L1)],
    ["L1-L2", lessons(L1, L2)],
    ["L1-L3", lessons(L1, L2, L3)],
    ["L1-L4", lessons(L1, L2, L3, L4)],
    ["transition", ALL_UNLOCKED],
  ];
  for (const [name, unlocked] of stages) {
    it(`${name}: 300 sentences per exercise`, () => {
      const rng = seeded(7);
      for (const exercise of availableExercises(unlocked)) {
        for (let i = 0; i < 300; i++) {
          const words = buildSentence(exercise, ENTRIES, unlocked, rng);
          expect(words).not.toBeNull();
          const parse = assertGrammatical(words!, unlocked);
          if (exercise === "akkusativ") expect(parse.some((p) => p.role === "akk-objekt")).toBe(true);
          if (exercise === "dativ") expect(parse.some((p) => p.role === "dat-objekt")).toBe(true);
        }
      }
    });
  }

  it("L1: only nominative and 3rd person, no objects, no locked word classes", () => {
    const u = lessons(L1);
    const rng = seeded(3);
    for (let i = 0; i < 200; i++) {
      const words = buildSentence("satzglieder", ENTRIES, u, rng)!;
      expect(words).toHaveLength(2);
      for (const w of words) expect(["victor", "legere", "esse", "adesse", "posse"]).not.toContain(w.vocabId);
    }
  });

  it("before the dative -ae is only Nom. Pl., so it may be the subject", () => {
    const u = lessons(L1, L2);
    expect(parseSentence([tok(amica, "nom.pl"), tok(ridere, "3pl")], u)).toHaveLength(1);
    expect(rolesFor(u)).not.toContain("dat-objekt");
  });

  it("uses the various orders and objects", () => {
    const u = lessons(L1, L2, L3, L4);
    const rng = seeded(11);
    const verbPositions = new Set<number>();
    const lengths = new Set<number>();
    for (let i = 0; i < 200; i++) {
      const words = buildSentence("satzglieder", ENTRIES, u, rng)!;
      verbPositions.add(words.findIndex((w) => ["ridere", "ambulare", "legere", "esse", "adesse"].includes(w.vocabId)));
      lengths.add(words.length);
    }
    expect([...verbPositions].sort()).toEqual([0, 1, 2, 3]);
    expect([...lengths].sort()).toEqual([2, 3, 4]);
  });

  it("plural-only subject forces a plural predicate", () => {
    const u = lessons(L1);
    const rng = seeded(5);
    const onlyDivitiae = [divitiae, ridere, ambulare].map(entry);
    for (let i = 0; i < 50; i++) {
      const words = buildSentence("praedikat", onlyDivitiae, u, rng)!;
      const verb = words.find((w) => w.vocabId !== "divitiae")!;
      expect(["rident", "ambulant"]).toContain(verb.form);
    }
  });

  it("esse only without objects, posse never", () => {
    const u = ALL_UNLOCKED;
    const rng = seeded(9);
    const words = [amica, hortus, esse, posse].map(entry);
    expect(buildSentence("akkusativ", words, u, rng)).toBeNull();
    expect(buildSentence("dativ", words, u, rng)).toBeNull();
    for (let i = 0; i < 50; i++) {
      const w = buildSentence("praedikat", words, u, rng)!;
      expect(w).toHaveLength(2);
      expect(w.some((x) => x.vocabId === "posse")).toBe(false);
    }
  });

  it("null without verbs, without nouns or when locked", () => {
    expect(buildSentence("praedikat", [amica].map(entry), ALL_UNLOCKED)).toBeNull();
    expect(buildSentence("praedikat", [ridere].map(entry), ALL_UNLOCKED)).toBeNull();
    expect(buildSentence("praedikat", ENTRIES, lessons(["subst.nom", "subst.dekl-a", "verb.3p"]))).toBeNull();
    // Akkusativ braucht ein zweites Substantiv
    expect(buildSentence("akkusativ", [amica, ridere].map(entry), ALL_UNLOCKED)).toBeNull();
  });

  it("buildSentenceTasks: a numbered round without solutions, empty when nothing can be built", () => {
    const tasks = buildSentenceTasks("akkusativ", ENTRIES, ALL_UNLOCKED, seeded(1));
    expect(tasks.map((t) => t.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
    for (const t of tasks) {
      expect(t).toMatchObject({ type: "sentence", exercise: "akkusativ", skillKey: "satz.akk-objekt" });
      expect(Object.keys(t.words[0]).sort()).toEqual(["form", "meanings", "term", "vocabId"]);
    }
    expect(buildSentenceTasks("akkusativ", [amica, ridere].map(entry), ALL_UNLOCKED)).toEqual([]);
  });
});

describe("parseSentence – Fallen", () => {
  it("a neuter is subject or object depending on the rest of the sentence", () => {
    const u = ALL_UNLOCKED;
    // templum (Nom./Akk.) + amicam (nur Akk.) → templum ist Subjekt
    const p = parseSentence([tok(templum, "nom.sg"), tok(amica, "akk.sg"), tok(ridere, "3sg")], u);
    expect(p.map((x) => x.map((r) => r.role))).toEqual([["subjekt", "akk-objekt", "praedikat"]]);
    // templum + amica (Nom.) → templum ist Objekt
    expect(parseSentence([tok(templum, "akk.sg"), tok(amica, "nom.sg"), tok(ridere, "3sg")], u).map((x) => x.map((r) => r.role))).toEqual([["akk-objekt", "subjekt", "praedikat"]]);
    // zwei Neutra: mehrdeutig
    const oppidum = lex("decl-o", "oppid", "oppidum", ["neuter"]);
    expect(parseSentence([tok(templum, "nom.sg"), tok(oppidum, "akk.sg"), tok(ridere, "3sg")], u)).toHaveLength(2);
  });

  it("-ae: the number of the predicate decides (dative unlocked)", () => {
    const u = ALL_UNLOCKED;
    // amicae + hortus (Nom. Sg.) + ridet → amicae ist Dativ
    expect(parseSentence([tok(amica, "dat.sg"), tok(hortus, "nom.sg"), tok(ridere, "3sg")], u).map((x) => x.map((r) => r.key))).toEqual([["dat.sg", "nom.sg", "3sg"]]);
    // amicae + rident → Nom. Pl.
    expect(parseSentence([tok(amica, "nom.pl"), tok(ridere, "3pl")], u).map((x) => x.map((r) => r.key))).toEqual([["nom.pl", "3pl"]]);
    // amicae + victores + rident: victores Nom./Akk. Pl., amicae Nom. Pl./Dat. Sg. → zwei Lesarten
    expect(parseSentence([tok(amica, "nom.pl"), tok(victor, "akk.pl"), tok(ridere, "3pl")], u)).toHaveLength(2);
  });

  it("rejects wrong agreement, two subjects, esse with an object and posse", () => {
    const u = ALL_UNLOCKED;
    expect(parseSentence([tok(hortus, "nom.sg"), tok(ridere, "3pl")], u)).toEqual([]);
    expect(parseSentence([tok(hortus, "nom.sg"), tok(amica, "nom.sg"), tok(ridere, "3sg")], u)).toEqual([]);
    expect(parseSentence([tok(hortus, "nom.sg"), tok(amica, "akk.sg"), tok(esse, "3sg")], u)).toEqual([]);
    expect(parseSentence([tok(hortus, "nom.sg"), tok(adesse, "3sg")], u)).toHaveLength(1);
    expect(parseSentence([tok(hortus, "nom.sg"), tok(posse, "3sg")], u)).toEqual([]);
    expect(parseSentence([tok(hortus, "nom.sg"), tok(ridere, "2sg")], u)).toEqual([]);
  });
});

describe("checkSentence", () => {
  const u4 = lessons(L1, L2, L3, L4);
  it("accepts a generated sentence and returns its parse", () => {
    const r = checkSentence("akkusativ", [tok(amica, "nom.sg"), tok(hortus, "akk.sg"), tok(ridere, "3sg")], u4);
    expect(r).toMatchObject({ ok: true });
  });
  it("400 for forms that do not exist, invalid sentences and the wrong shape for the exercise", () => {
    expect(checkSentence("praedikat", [{ lex: amica, form: "amicus" }, tok(ridere, "3sg")], u4)).toMatchObject({ ok: false, status: 400 });
    expect(checkSentence("praedikat", [tok(amica, "nom.sg"), tok(ridere, "3pl")], u4)).toMatchObject({ ok: false, status: 400 });
    expect(checkSentence("akkusativ", [tok(amica, "nom.sg"), tok(ridere, "3sg")], u4)).toMatchObject({ ok: false, status: 400 });
    expect(checkSentence("dativ", [tok(amica, "nom.sg"), tok(hortus, "akk.sg"), tok(ridere, "3sg")], u4)).toMatchObject({ ok: false, status: 400 });
  });
  it("409 when the unlock changed: exercise, form or role locked, or the sentence became ambiguous", () => {
    const u1 = lessons(L1);
    expect(checkSentence("akkusativ", [tok(amica, "nom.sg"), tok(hortus, "akk.sg"), tok(ridere, "3sg")], u1)).toMatchObject({ ok: false, status: 409 });
    expect(checkSentence("praedikat", [tok(amica, "nom.sg"), tok(hortus, "akk.sg"), tok(ridere, "3sg")], u1)).toMatchObject({ ok: false, status: 409 });
    // Akk. frei, aber Akkusativ-Objekt nicht angehakt
    const noAkkObject = lessons(L1, ["subst.akk", "subst.dekl-a", "subst.dekl-o"]);
    expect(checkSentence("praedikat", [tok(amica, "nom.sg"), tok(hortus, "akk.sg"), tok(ridere, "3sg")], noAkkObject)).toMatchObject({ ok: false, status: 409 });
    // vor dem Dativ eindeutig, danach mehrdeutig
    const s = [tok(amica, "nom.pl"), tok(victor, "akk.pl"), tok(ridere, "3pl")];
    expect(checkSentence("akkusativ", s, lessons(L1, L2, L3))).toMatchObject({ ok: true });
    expect(checkSentence("akkusativ", s, u4)).toMatchObject({ ok: false, status: 409 });
  });
});

describe("gradeSentence", () => {
  const tokens = [tok(hortus, "akk.sg"), tok(amica, "nom.pl"), tok(victor, "dat.sg"), tok(ridere, "3pl")];
  const parse: Reading[] = parseSentence(tokens, ALL_UNLOCKED)[0];

  it("praedikat: word and number", () => {
    expect(gradeSentence({ exercise: "praedikat", index: 3, numerus: "pl" }, tokens, parse).correct).toBe(true);
    expect(gradeSentence({ exercise: "praedikat", index: 3, numerus: "sg" }, tokens, parse).correct).toBe(false);
    const r = gradeSentence({ exercise: "praedikat", index: 1, numerus: "pl" }, tokens, parse);
    expect(r.correct).toBe(false);
    expect(r.solution).toBe("Prädikat: „rident“ (Plural) – wie das Subjekt „amicae“ (Nom. Pl.).");
  });

  it("akkusativ/dativ: exactly the objects of that case", () => {
    expect(gradeSentence({ exercise: "akkusativ", indices: [0] }, tokens, parse).correct).toBe(true);
    expect(gradeSentence({ exercise: "akkusativ", indices: [0, 1] }, tokens, parse).correct).toBe(false);
    expect(gradeSentence({ exercise: "akkusativ", indices: [] }, tokens, parse).correct).toBe(false);
    expect(gradeSentence({ exercise: "dativ", indices: [2] }, tokens, parse)).toMatchObject({ correct: true, solution: "Dativ: „victori“ (Dat. Sg.)." });
    expect(gradeSentence({ exercise: "dativ", indices: [1] }, tokens, parse).correct).toBe(false);
  });

  it("satzglieder: every role, with the analysis of each word", () => {
    const right = gradeSentence({ exercise: "satzglieder", roles: ["akk-objekt", "subjekt", "dat-objekt", "praedikat"] }, tokens, parse);
    expect(right.correct).toBe(true);
    expect(right.words).toEqual([
      { form: "hortum", role: "akk-objekt", analysis: "Akk. Sg." },
      { form: "amicae", role: "subjekt", analysis: "Nom. Pl." },
      { form: "victori", role: "dat-objekt", analysis: "Dat. Sg." },
      { form: "rident", role: "praedikat", analysis: "3. Pers. Pl." },
    ]);
    expect(gradeSentence({ exercise: "satzglieder", roles: ["akk-objekt", "dat-objekt", "subjekt", "praedikat"] }, tokens, parse).correct).toBe(false);
    expect(gradeSentence({ exercise: "satzglieder", roles: ["akk-objekt", "subjekt", "dat-objekt"] }, tokens, parse).correct).toBe(false);
  });

  it("skills hit: the exercise's, plus the objects for satzglieder", () => {
    const hit = (e: SentenceExercise) => sentenceSkills(e, parse);
    expect(hit("praedikat")).toEqual(["satz.subjekt-praedikat"]);
    expect(hit("akkusativ")).toEqual(["satz.akk-objekt"]);
    expect(hit("dativ")).toEqual(["satz.dat-objekt"]);
    expect(hit("satzglieder")).toEqual(["satz.subjekt-praedikat", "satz.akk-objekt", "satz.dat-objekt"]);
  });

  it("ALL_FEATURES is the full set (sanity for the 400/409 split)", () => {
    expect(ALL_FEATURES.size).toBe(12);
  });
});
