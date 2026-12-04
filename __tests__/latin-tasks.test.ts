import { describe, it, expect } from "vitest";
import type { Lexeme } from "@/lib/latin/forms";
import { ALL_FEATURES } from "@/lib/latin/forms";
import { ALL_UNLOCKED, featuresFor, unlockedFrom } from "@/lib/latin/skills";
import {
  buildTasks,
  changeLabel,
  checkLemma,
  checkSort,
  gradeBuild,
  gradeIdentify,
  gradeLemma,
  gradeSort,
  lemmaSkills,
  skillFits,
  sortSkills,
  validKeys,
  type ChainTask,
  type LemmaCandidate,
  type LemmaTask,
  type SortTask,
  type SortTile,
  type Task,
  type TaskEntry,
  type TrapWord,
  type WordTask,
} from "@/lib/latin/tasks";
import { analyze, formOf } from "@/lib/latin/forms";
import { taskVocabIds } from "./helpers";

/** ALE-99: Aufgaben und Bewertung, mit eigenen Beispielwörtern und festem Zufall. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });
const entry = (l: Lexeme): TaskEntry => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: [`Bedeutung ${l.lemma}`] } });

const puella = lex("decl-a", "puell", "puella");
const templum = lex("decl-o", "templ", "templum", ["neuter"]);
const divitiae = lex("decl-a", "diviti", "divitiae", ["pluralOnly"]);
const ambulare = lex("conj-a", "ambul", "ambulare");
const esse = lex("esse", "", "esse");
const ENTRIES = [puella, templum, divitiae, ambulare, esse].map(entry);
/** Aufgaben zu einem Wort und Merkmal (ohne Einordnen und Form → Lernform). */
const wordTasks = (tasks: Task[]): WordTask[] => tasks.filter((t): t is WordTask => t.type !== "sort" && t.type !== "lemma");

/** Deterministischer Zufall (LCG), damit die Tests reproduzierbar sind. */
function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

describe("gradeIdentify – alle antippen", () => {
  it("requires exactly all readings of an ambiguous form", () => {
    expect(gradeIdentify(puella, "dat.sg", ["dat.sg", "nom.pl"], ALL_FEATURES).correct).toBe(true);
    expect(gradeIdentify(puella, "nom.pl", ["nom.pl", "dat.sg"], ALL_FEATURES).correct).toBe(true);
    expect(gradeIdentify(puella, "dat.sg", ["dat.sg"], ALL_FEATURES).correct).toBe(false);
    expect(gradeIdentify(puella, "dat.sg", ["dat.sg", "nom.pl", "akk.pl"], ALL_FEATURES).correct).toBe(false);
    expect(gradeIdentify(puella, "dat.sg", [], ALL_FEATURES).correct).toBe(false);
  });
  it("explains with all readings and the table", () => {
    const r = gradeIdentify(templum, "akk.pl", ["akk.pl"], ALL_FEATURES);
    expect(r).toMatchObject({ correct: false, expected: ["nom.pl", "akk.pl"], solution: "„templa“ ist Nom. Pl. oder Akk. Pl." });
    expect(r.table).toHaveLength(6);
  });
  it("unique forms need one chip", () => {
    expect(gradeIdentify(ambulare, "2pl", ["2pl"], ALL_FEATURES).correct).toBe(true);
    expect(gradeIdentify(esse, "3pl", ["3pl"], ALL_FEATURES).correct).toBe(true);
  });
});

describe("gradeBuild", () => {
  it("accepts input without macrons, with macrons and in any case", () => {
    expect(gradeBuild(puella, "dat.pl", "puellis", ALL_FEATURES).correct).toBe(true);
    expect(gradeBuild(puella, "dat.pl", "puellīs", ALL_FEATURES).correct).toBe(true);
    expect(gradeBuild(puella, "dat.pl", " Puellis ", ALL_FEATURES).correct).toBe(true);
    expect(gradeBuild(puella, "dat.pl", "", ALL_FEATURES).correct).toBe(false);
  });
  it("diagnoses a wrong form of the same word", () => {
    expect(gradeBuild(puella, "akk.pl", "puellae", ALL_FEATURES)).toMatchObject({
      correct: false,
      solution: "puellas",
      diagnosis: "„puellae“ ist Dat. Sg. oder Nom. Pl. – gefragt war Akk. Pl. (puellas).",
    });
    expect(gradeBuild(puella, "akk.pl", "puellus", ALL_FEATURES).diagnosis).toBeNull();
  });
});

describe("skills and valid keys", () => {
  it("matches skills to paradigms", () => {
    expect(skillFits("verb.praesens", ambulare)).toBe(true);
    expect(skillFits("verb.praesens", esse)).toBe(false);
    expect(skillFits("verb.esse-posse", esse)).toBe(true);
    expect(skillFits("subst.dat", puella)).toBe(true);
    expect(skillFits("subst.nom-akk", ambulare)).toBe(false);
  });
  it("Pluralwörter have no singular keys", () => {
    expect(validKeys(divitiae)).toEqual(["nom.pl", "akk.pl", "dat.pl"]);
  });
  it("changeLabel names the changed feature", () => {
    expect(changeLabel("nom.sg", "nom.pl")).toBe("Pl.");
    expect(changeLabel("nom.pl", "akk.pl")).toBe("Akk.");
    expect(changeLabel("1sg", "2sg")).toBe("2. Pers.");
    expect(changeLabel("2sg", "2pl")).toBe("Pl.");
  });
});

describe("buildTasks", () => {
  const many = (topic: Parameters<typeof buildTasks>[0], seeds = 20): Task[] => Array.from({ length: seeds }, (_, i) => buildTasks(topic, ENTRIES, ALL_UNLOCKED, seeded(i + 1))).flat();

  it("builds a round of 10 tasks with all five types", () => {
    expect(buildTasks("gemischt", ENTRIES, ALL_UNLOCKED, seeded(7))).toHaveLength(10);
    const types = new Set(many("gemischt").map((t) => t.type));
    expect(types).toEqual(new Set(["identify", "build", "chain", "sort", "lemma"]));
  });

  it("only uses words that fit the topic", () => {
    for (const t of many("esse-posse")) for (const id of taskVocabIds(t)) expect(id).toBe("esse");
    for (const t of many("verben")) for (const id of taskVocabIds(t)) expect(id).toBe("ambulare");
    for (const t of many("dativ")) for (const id of taskVocabIds(t)) expect(["puella", "templum", "divitiae"]).toContain(id);
    expect(buildTasks("esse-posse", [entry(puella)], ALL_UNLOCKED, seeded(1))).toEqual([]);
  });

  it("Dativ: build targets are dative, chains reach the dative", () => {
    const tasks = many("dativ");
    for (const t of tasks) if (t.type === "build") expect(t.key.startsWith("dat.")).toBe(true);
    for (const t of tasks.filter((t): t is ChainTask => t.type === "chain")) expect(t.steps.some((s) => s.key.startsWith("dat."))).toBe(true);
    expect(tasks.every((t) => t.skillKey === "subst.dat")).toBe(true);
  });

  it("Nominativ/Akkusativ never asks for the dative to be built", () => {
    for (const t of many("nom-akk")) {
      if (t.type === "build") expect(t.key.startsWith("dat.")).toBe(false);
      if (t.type === "chain") expect(t.steps.every((s) => !s.key.startsWith("dat."))).toBe(true);
    }
  });

  it("Pluralwörter: no singular targets or chain steps", () => {
    const only = [entry(divitiae)];
    for (let i = 0; i < 40; i++) {
      for (const t of buildTasks("gemischt", only, ALL_UNLOCKED, seeded(i + 1))) {
        if (t.type === "build") expect(t.key.endsWith(".pl")).toBe(true);
        if (t.type === "identify") expect(t.key.endsWith(".pl")).toBe(true);
        if (t.type === "chain") {
          expect(t.startKey).toBe("nom.pl");
          expect(t.steps.every((s) => s.key.endsWith(".pl"))).toBe(true);
        }
      }
    }
  });

  it("chains change exactly one feature per step and tasks contain no solutions", () => {
    for (const t of many("gemischt").filter((t): t is ChainTask => t.type === "chain")) {
      expect(t.steps.length).toBeGreaterThan(0);
      expect(t.start).toBeTruthy();
      expect(t.steps.every((s) => s.change.length > 0)).toBe(true);
    }
    for (const t of many("gemischt")) {
      if (t.type === "build") expect(t).not.toHaveProperty("form");
    }
  });
});

describe("ALE-100: nur freigeschaltete Merkmale", () => {
  const before = unlockedFrom([{ skills: ["subst.nom-akk"] }]);
  const known = featuresFor(puella, before);

  it("identify counts only unlocked readings: puellae before the dative is only Nom. Pl.", () => {
    expect(gradeIdentify(puella, "nom.pl", ["nom.pl"], known)).toMatchObject({ correct: true, expected: ["nom.pl"], solution: "„puellae“ ist Nom. Pl." });
    expect(gradeIdentify(puella, "nom.pl", ["nom.pl", "dat.sg"], known).correct).toBe(false);
    expect(gradeIdentify(puella, "nom.pl", ["nom.pl"], ALL_FEATURES).correct).toBe(false);
  });

  it("diagnosis and table only use unlocked features", () => {
    const r = gradeBuild(puella, "akk.pl", "puellae", known);
    expect(r.diagnosis).toBe("„puellae“ ist Nom. Pl. – gefragt war Akk. Pl. (puellas).");
    expect(r.table.map((t) => t.key)).toEqual(["nom.sg", "akk.sg", "nom.pl", "akk.pl"]);
  });

  it("buildTasks: no locked topic, target, chip or word class", () => {
    const all = Array.from({ length: 20 }, (_, i) => buildTasks("gemischt", ENTRIES, before, seeded(i + 1))).flat();
    expect(all.length).toBeGreaterThan(0);
    for (const t of all) {
      for (const id of taskVocabIds(t)) expect(["puella", "templum", "divitiae"]).toContain(id);
      expect(t.skillKey).toBe("subst.nom-akk");
      if (t.type === "sort") expect(t.cells.some((c) => c.startsWith("dat."))).toBe(false);
    }
    const tasks = wordTasks(all);
    for (const t of tasks) {
      if (t.type === "identify") expect(t.chips.some((c) => c.startsWith("dat."))).toBe(false);
      const keys = t.type === "chain" ? [t.startKey, ...t.steps.map((s) => s.key)] : [t.key];
      expect(keys.some((k) => k.startsWith("dat."))).toBe(false);
    }
    expect(buildTasks("dativ", ENTRIES, before, seeded(1))).toEqual([]);
  });

  it("Dativ only (no Nom./Akk.): identify and chains stay in the dative", () => {
    const datOnly = unlockedFrom([{ skills: ["subst.dat"] }]);
    const tasks = wordTasks(Array.from({ length: 20 }, (_, i) => buildTasks("dativ", ENTRIES, datOnly, seeded(i + 1))).flat());
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      const keys = t.type === "chain" ? [t.startKey, ...t.steps.map((s) => s.key)] : [t.key];
      expect(keys.every((k) => k.startsWith("dat."))).toBe(true);
      if (t.type === "identify") expect(t.chips.every((c) => c.startsWith("dat."))).toBe(true);
    }
  });

  it("only words of unlocked declensions", () => {
    const oOnly = unlockedFrom([{ skills: ["subst.nom-akk", "subst.dekl-o"] }]);
    for (let i = 0; i < 20; i++) for (const t of buildTasks("nom-akk", ENTRIES, oOnly, seeded(i + 1))) for (const id of taskVocabIds(t)) expect(id).toBe("templum");
  });
});

describe("ALE-104: Fehlerdiagnose beim Bestimmen", () => {
  it("explains a tapped reading that is another form of the same word", () => {
    // gezeigt: templa (Nom./Akk. Pl.), angetippt: Akk. Sg.
    expect(gradeIdentify(templum, "akk.pl", ["akk.sg"], ALL_FEATURES).diagnosis).toBe("„templum“ ist Akk. Sg. – gefragt war Nom. Pl. oder Akk. Pl. (templa).");
    expect(gradeIdentify(ambulare, "3pl", ["3sg"], ALL_FEATURES).diagnosis).toBe("„ambulat“ ist 3. Pers. Sg. – gefragt war 3. Pers. Pl. (ambulant).");
  });
  it("one sentence per wrong chip; none when right, only incomplete, or the chip has no form", () => {
    expect(gradeIdentify(ambulare, "3pl", ["1sg", "3sg"], ALL_FEATURES).diagnosis).toBe(
      "„ambulo“ ist 1. Pers. Sg. – gefragt war 3. Pers. Pl. (ambulant). „ambulat“ ist 3. Pers. Sg. – gefragt war 3. Pers. Pl. (ambulant).",
    );
    expect(gradeIdentify(puella, "dat.sg", ["dat.sg", "nom.pl"], ALL_FEATURES).diagnosis).toBeNull();
    expect(gradeIdentify(puella, "dat.sg", ["dat.sg"], ALL_FEATURES).diagnosis).toBeNull();
    expect(gradeIdentify(divitiae, "akk.pl", ["akk.sg"], ALL_FEATURES).diagnosis).toBeNull(); // Pluralwort: kein Sg.
    // gleiche Schreibweise: ein Satz
    expect(gradeIdentify(templum, "akk.pl", ["nom.sg", "akk.sg"], ALL_FEATURES).diagnosis).toBe("„templum“ ist Nom. Sg. oder Akk. Sg. – gefragt war Nom. Pl. oder Akk. Pl. (templa).");
  });
  it("only unlocked forms are named", () => {
    const known = featuresFor(puella, unlockedFrom([{ skills: ["subst.nom-akk"] }]));
    expect(gradeIdentify(puella, "akk.pl", ["dat.pl"], known).diagnosis).toBeNull();
  });
});

describe("ALE-104: Einordnen", () => {
  const traps: TrapWord[] = [
    { vocabId: "et", term: "et" },
    { vocabId: "saepe", term: "saepe" },
    { vocabId: "phrase", term: "et … et" },
    { vocabId: "clash", term: "puellae" }, // wäre eine Form – nie eine Falle
  ];
  const sorts = (topic: Parameters<typeof buildTasks>[0], unlocked = ALL_UNLOCKED, entries = ENTRIES) =>
    Array.from({ length: 40 }, (_, i) => buildTasks(topic, entries, unlocked, seeded(i + 1), 10, traps))
      .flat()
      .filter((t): t is SortTask => t.type === "sort");
  const lexOf = new Map(ENTRIES.map((e) => [e.word.vocabId, e.lexeme]));
  const trapTerm = new Map(traps.map((t) => [t.vocabId, t.term]));
  const checkTiles = (t: SortTask) => t.items.map((i) => ({ lex: lexOf.get(i.vocabId) ?? null, term: trapTerm.get(i.vocabId) ?? "", form: i.form, cell: null }));

  it("3–4 distinct forms of fitting words plus 1–2 traps; traps are single words and never a form", () => {
    const tasks = sorts("gemischt");
    expect(tasks.length).toBeGreaterThan(5);
    const trapCounts = new Set<number>();
    for (const t of tasks) {
      const forms = t.items.filter((i) => lexOf.has(i.vocabId));
      const trapItems = t.items.filter((i) => !lexOf.has(i.vocabId));
      expect(forms.length).toBeGreaterThanOrEqual(3);
      expect(forms.length).toBeLessThanOrEqual(4);
      expect(new Set(t.items.map((i) => i.form)).size).toBe(t.items.length);
      for (const i of trapItems) expect(["et", "saepe"]).toContain(i.vocabId);
      trapCounts.add(trapItems.length);
      for (const f of forms) expect(skillFits(t.skillKey, lexOf.get(f.vocabId)!)).toBe(true);
      expect(t).not.toHaveProperty("traps");
    }
    expect(trapCounts).toEqual(new Set([1, 2])); // die Zahl der Fallen wechselt
  });

  it("no form is also a form of another word of the task (only one right reading per word)", () => {
    const rosa = lex("decl-a", "ros", "rosa");
    const dominus = lex("decl-o", "domin", "dominus");
    const domina = lex("decl-a", "domin", "domina"); // dominis: Dat. Pl. beider Wörter
    const entries = [rosa, dominus, domina].map(entry);
    const ids = new Map(entries.map((e) => [e.word.vocabId, e.lexeme]));
    const tasks = sorts("dativ", ALL_UNLOCKED, entries);
    expect(tasks.length).toBeGreaterThan(5);
    expect(tasks.some((t) => new Set(t.items.map((i) => i.vocabId)).size > 1)).toBe(true);
    for (const t of tasks) {
      const words = t.items.filter((i) => ids.has(i.vocabId));
      for (const i of words) {
        const others = [...new Set(words.map((w) => w.vocabId))].filter((id) => id !== i.vocabId).map((id) => ids.get(id)!);
        expect(analyze(i.form, others)).toEqual([]);
      }
    }
  });

  it("every generated task passes the server check", () => {
    for (const t of sorts("gemischt")) expect(checkSort(t.skillKey, checkTiles(t), ALL_UNLOCKED)).toEqual({ ok: true });
    const before = unlockedFrom([{ skills: ["subst.nom-akk"] }]);
    for (const t of sorts("gemischt", before)) {
      expect(checkSort(t.skillKey, checkTiles(t), before)).toEqual({ ok: true });
      expect(t.cells).toEqual(["nom.sg", "akk.sg", "nom.pl", "akk.pl"]);
    }
  });

  it("dativ has a dative form; nom-akk none; without traps there are only forms", () => {
    for (const t of sorts("dativ")) expect(t.items.some((i) => lexOf.has(i.vocabId) && analyze(i.form, [lexOf.get(i.vocabId)!]).some((a) => a.key.startsWith("dat.")))).toBe(true);
    for (const t of sorts("nom-akk")) {
      for (const i of t.items.filter((i) => lexOf.has(i.vocabId))) expect(analyze(i.form, [lexOf.get(i.vocabId)!]).some((a) => !a.key.startsWith("dat."))).toBe(true);
    }
    const plain = Array.from({ length: 30 }, (_, i) => buildTasks("verben", ENTRIES, ALL_UNLOCKED, seeded(i + 1))).flat().filter((t): t is SortTask => t.type === "sort");
    for (const t of plain) expect(t.items.every((i) => i.vocabId === "ambulare")).toBe(true);
  });

  const tile = (lex: Lexeme | null, form: string, cell: SortTile["cell"], vocabId = lex?.vocabId ?? "trap"): SortTile => ({ vocabId, lex, form, cell, known: lex ? ALL_FEATURES : new Set() });

  it("gradeSort: any valid cell, traps to none; sortSkills splits right and wrong skills", () => {
    const tiles = [tile(puella, "puellae", "dat.sg"), tile(puella, "puellam", "nom.sg"), tile(templum, "templis", "dat.pl"), tile(null, "saepe", "akk.sg")];
    const r = gradeSort(tiles);
    expect(r.correct).toBe(false);
    expect(r.items.map((i) => i.correct)).toEqual([true, false, true, false]);
    expect(r.items[0].expected).toEqual(["dat.sg", "nom.pl"]);
    expect(sortSkills(tiles, r, ALL_UNLOCKED)).toEqual({ right: ["subst.nom", "subst.dat", "subst.dekl-o"], wrong: ["subst.akk", "subst.dekl-a"] });
  });

  it("checkSort rejects mismatches (400) and locked grammar (409)", () => {
    const base = [
      { lex: puella, term: "puella", form: "puella", cell: null },
      { lex: puella, term: "puella", form: "puellam", cell: null },
      { lex: templum, term: "templum", form: "templis", cell: null },
    ];
    expect(checkSort("subst.dat", base, ALL_UNLOCKED)).toEqual({ ok: true });
    expect(checkSort("subst.dat", base.slice(0, 2), ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkSort("verb.praesens", base, ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkSort("subst.dat", [...base, { lex: null, term: "saepe", form: "nunc", cell: null }], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkSort("subst.dat", [...base, { lex: null, term: "puellis", form: "puellis", cell: null }], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkSort("subst.dat", [...base, { lex: null, term: "et … et", form: "et … et", cell: null }], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkSort("subst.dat", [...base.slice(0, 2), { ...base[2], cell: "3sg" }], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    const nomAkk = unlockedFrom([{ skills: ["subst.nom-akk"] }]);
    expect(checkSort("subst.nom-akk", base, nomAkk)).toMatchObject({ ok: false, status: 409 }); // templis: Dativ gesperrt
    expect(checkSort("subst.dat", base.slice(0, 2).concat({ ...base[0], form: "puellas" }), nomAkk)).toMatchObject({ ok: false, status: 409 }); // Thema gesperrt
  });
});

describe("ALE-104: Form → Lernform", () => {
  const amica = lex("decl-a", "amic", "amica");
  const servus = lex("decl-o", "serv", "servus");
  const twin = { ...lex("decl-a", "puell", "puella"), vocabId: "puella-2" }; // gleiches Wort in einer zweiten Lektion
  const NOUNS = [puella, templum, amica, servus].map(entry);
  const lemmas = (entries: TaskEntry[], unlocked = ALL_UNLOCKED) =>
    Array.from({ length: 40 }, (_, i) => buildTasks("nom-akk", entries, unlocked, seeded(i + 1)))
      .flat()
      .filter((t): t is LemmaTask => t.type === "lemma");
  const byId = new Map([...NOUNS, entry(twin)].map((e) => [e.word.vocabId, e]));

  it("2–4 candidates of the topic with distinct lemmas and meanings; the form belongs to exactly one; no target id", () => {
    const tasks = lemmas([...NOUNS, entry(twin)]);
    expect(tasks.length).toBeGreaterThan(5);
    for (const t of tasks) {
      expect(t.lemmas.length).toBeGreaterThanOrEqual(2);
      expect(t.lemmas.length).toBeLessThanOrEqual(4);
      expect(new Set(t.meanings.map((m) => m.vocabId))).toEqual(new Set(t.lemmas.map((l) => l.vocabId)));
      const cands = t.lemmas.map((l) => byId.get(l.vocabId)!);
      expect(new Set(cands.map((c) => c.lexeme.lemma)).size).toBe(cands.length);
      expect(cands.filter((c) => analyze(t.form, [c.lexeme]).length > 0)).toHaveLength(1);
      expect(Object.keys(t).sort()).toEqual(["form", "id", "lemmas", "meanings", "skillKey", "type"]);
      expect(checkLemma(t.skillKey, t.form, cands.map((c) => c.lexeme), ALL_UNLOCKED)).toEqual({ ok: true });
    }
  });

  it("no lemma task without a second word or with equal meanings", () => {
    expect(lemmas([entry(puella)])).toEqual([]);
    const same = [puella, amica].map((l) => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: ["Freundin"] } }));
    expect(lemmas(same)).toEqual([]);
  });

  it("only unlocked forms and fitting words", () => {
    const nomOnly = unlockedFrom([{ skills: ["subst.nom", "subst.dekl-a"] }]);
    for (const t of Array.from({ length: 40 }, (_, i) => buildTasks("nom-akk", [...NOUNS, entry(ambulare)], nomOnly, seeded(i + 1))).flat()) {
      if (t.type !== "lemma") continue;
      expect(t.lemmas.every((l) => ["puella", "amica"].includes(l.vocabId))).toBe(true);
      expect(["puella", "puellae", "amica", "amicae"]).toContain(t.form);
    }
  });

  const cand = (l: Lexeme, term: string, meaning: string): LemmaCandidate => ({ lex: l, term, meanings: [meaning], known: ALL_FEATURES });
  const cands = [cand(puella, "puella, -ae f", "Mädchen"), cand(amica, "amica, -ae f", "Freundin")];

  it("gradeLemma: right word and its meaning; solution and table of the word", () => {
    expect(gradeLemma("puellam", cands, "puella", "puella")).toMatchObject({ correct: true, expected: ["puella"], solution: "„puellam“ gehört zu puella, -ae f – „Mädchen“." });
    expect(gradeLemma("puellam", cands, "puella", "amica").correct).toBe(false);
    expect(gradeLemma("puellam", cands, "amica", "amica").correct).toBe(false);
    expect(gradeLemma("puellam", cands, "puella", "puella").table).toHaveLength(6);
    expect(lemmaSkills("puellam", cands, ALL_UNLOCKED)).toEqual(["subst.akk", "subst.dekl-a"]);
  });

  it("checkLemma: 400 for words of another topic or a foreign form, 409 when locked", () => {
    expect(checkLemma("subst.nom-akk", "puellam", [puella, amica], ALL_UNLOCKED)).toEqual({ ok: true });
    expect(checkLemma("subst.nom-akk", "puellam", [puella, ambulare], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkLemma("subst.nom-akk", "ambulat", [puella, amica], ALL_UNLOCKED)).toMatchObject({ ok: false, status: 400 });
    expect(checkLemma("subst.nom-akk", "puellam", [puella, amica], unlockedFrom([{ skills: ["subst.nom"] }]))).toMatchObject({ ok: false, status: 409 });
  });

  it("formOf stays the source of the shown form", () => {
    for (const t of lemmas(NOUNS)) expect(NOUNS.some((e) => [puella, templum, amica, servus].includes(e.lexeme) && Object.values(["nom.sg", "akk.sg", "nom.pl", "akk.pl"]).some((k) => formOf(e.lexeme, k as "nom.sg") === t.form))).toBe(true);
  });
});
