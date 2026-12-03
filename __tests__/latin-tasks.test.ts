import { describe, it, expect } from "vitest";
import type { Lexeme } from "@/lib/latin/forms";
import { ALL_FEATURES } from "@/lib/latin/forms";
import { ALL_UNLOCKED, featuresFor, unlockedFrom } from "@/lib/latin/skills";
import { buildTasks, changeLabel, gradeBuild, gradeIdentify, skillFits, validKeys, type ChainTask, type Task, type TaskEntry } from "@/lib/latin/tasks";

/** ALE-99: Aufgaben und Bewertung, mit eigenen Beispielwörtern und festem Zufall. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });
const entry = (l: Lexeme): TaskEntry => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: ["x"] } });

const puella = lex("decl-a", "puell", "puella");
const templum = lex("decl-o", "templ", "templum", ["neuter"]);
const divitiae = lex("decl-a", "diviti", "divitiae", ["pluralOnly"]);
const ambulare = lex("conj-a", "ambul", "ambulare");
const esse = lex("esse", "", "esse");
const ENTRIES = [puella, templum, divitiae, ambulare, esse].map(entry);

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

  it("builds a round of 10 tasks with all three types", () => {
    expect(buildTasks("gemischt", ENTRIES, ALL_UNLOCKED, seeded(7))).toHaveLength(10);
    const types = new Set(many("gemischt").map((t) => t.type));
    expect(types).toEqual(new Set(["identify", "build", "chain"]));
  });

  it("only uses words that fit the topic", () => {
    for (const t of many("esse-posse")) expect(t.vocabId).toBe("esse");
    for (const t of many("verben")) expect(t.vocabId).toBe("ambulare");
    for (const t of many("dativ")) expect(["puella", "templum", "divitiae"]).toContain(t.vocabId);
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
    const tasks = Array.from({ length: 20 }, (_, i) => buildTasks("gemischt", ENTRIES, before, seeded(i + 1))).flat();
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      expect(["puella", "templum", "divitiae"]).toContain(t.vocabId);
      expect(t.skillKey).toBe("subst.nom-akk");
      if (t.type === "identify") expect(t.chips.some((c) => c.startsWith("dat."))).toBe(false);
      const keys = t.type === "chain" ? [t.startKey, ...t.steps.map((s) => s.key)] : [t.key];
      expect(keys.some((k) => k.startsWith("dat."))).toBe(false);
    }
    expect(buildTasks("dativ", ENTRIES, before, seeded(1))).toEqual([]);
  });

  it("Dativ only (no Nom./Akk.): identify and chains stay in the dative", () => {
    const datOnly = unlockedFrom([{ skills: ["subst.dat"] }]);
    const tasks = Array.from({ length: 20 }, (_, i) => buildTasks("dativ", ENTRIES, datOnly, seeded(i + 1))).flat();
    expect(tasks.length).toBeGreaterThan(0);
    for (const t of tasks) {
      const keys = t.type === "chain" ? [t.startKey, ...t.steps.map((s) => s.key)] : [t.key];
      expect(keys.every((k) => k.startsWith("dat."))).toBe(true);
      if (t.type === "identify") expect(t.chips.every((c) => c.startsWith("dat."))).toBe(true);
    }
  });

  it("only words of unlocked declensions", () => {
    const oOnly = unlockedFrom([{ skills: ["subst.nom-akk", "subst.dekl-o"] }]);
    for (let i = 0; i < 20; i++) for (const t of buildTasks("nom-akk", ENTRIES, oOnly, seeded(i + 1))) expect(t.vocabId).toBe("templum");
  });
});
