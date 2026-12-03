import { describe, it, expect } from "vitest";
import { formOf, type Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, unlockedFrom } from "@/lib/latin/skills";
import { skillFits, type TaskEntry } from "@/lib/latin/tasks";
import { NEW_PROGRESS, type GrammarProgressState } from "@/lib/latin/progress";
import { buildDueRound, dueUnits, progressKey, topicSkillFor, type ProgressRow } from "@/lib/latin/due";

/** ALE-101: „Fällige Grammatik“ (rein, mit eigenen Beispielwörtern und festem Zufall). */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });
const entry = (l: Lexeme): TaskEntry => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: ["x"] } });
const lessons = (...lists: string[][]) => unlockedFrom(lists.map((skills) => ({ skills })));

const puella = lex("decl-a", "puell", "puella");
const hortus = lex("decl-o", "hort", "hortus");
const victor = lex("decl-kons", "victor", "victor");
const ambulare = lex("conj-a", "ambul", "ambulare");
const esse = lex("esse", "", "esse");

function seeded(seed: number) {
  let s = seed;
  return () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
}

const NOW = new Date("2026-12-10T10:00:00Z");
const DAYS_AGO = (n: number) => new Date(NOW.getTime() - n * 24 * 60 * 60 * 1000);
const row = (skillKey: string, mode: string, over: Partial<GrammarProgressState>): ProgressRow => ({ skillKey, mode, ...NEW_PROGRESS, ...over });
const progress = (...rows: ProgressRow[]) => new Map(rows.map((r) => [progressKey(r.skillKey, r.mode), r]));
const unitIds = (units: { skill: string; mode: string }[]) => units.map((u) => `${u.skill}/${u.mode}`);

describe("topicSkillFor", () => {
  it("derives the topic key the answer route checks", () => {
    expect(topicSkillFor(puella, "dat.pl")).toBe("subst.dat");
    expect(topicSkillFor(puella, "akk.sg")).toBe("subst.nom-akk");
    expect(topicSkillFor(esse, "1sg")).toBe("verb.esse-posse");
    expect(topicSkillFor(ambulare, "2pl")).toBe("verb.praesens");
    for (const [l, k] of [[puella, "nom.sg"], [esse, "3pl"], [ambulare, "1sg"]] as const) expect(skillFits(topicSkillFor(l, k), l)).toBe(true);
  });
});

describe("dueUnits", () => {
  it("only unlocked skills with words to practise; new units are due in erkennen only", () => {
    const u = lessons(["subst.nom", "subst.dekl-a", "subst.dekl-kons"]);
    const units = dueUnits([puella, hortus, ambulare].map(entry), u, progress(), NOW);
    // dekl-kons ist frei, aber ohne Wort → keine Einheit; o-Deklination und Verben gesperrt
    expect(unitIds(units.all)).toEqual(["subst.nom/erkennen", "subst.dekl-a/erkennen"]);
    expect(units.all.every((x) => x.due)).toBe(true);
  });

  it("bilden only from box 2 in erkennen of the same skill (and of every skill the pair hits)", () => {
    const u = lessons(["subst.nom", "subst.dekl-a"]);
    const p = progress(row("subst.nom", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(1) }), row("subst.dekl-a", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(1) }));
    expect(unitIds(dueUnits([entry(puella)], u, p, NOW).all)).toEqual(["subst.nom/erkennen", "subst.nom/bilden", "subst.dekl-a/erkennen", "subst.dekl-a/bilden"]);
  });

  it("no bilden unit when every pair also hits a skill still in box 1 of erkennen", () => {
    const u = lessons(["subst.nom", "subst.dekl-a"]);
    // nom in Fach 2, aber jede Nominativ-Form eines a-Wortes trifft auch dekl-a (Fach 1) → keine Bilden-Aufgabe möglich
    const p = progress(row("subst.nom", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(1) }));
    expect(unitIds(dueUnits([entry(puella)], u, p, NOW).all)).toEqual(["subst.nom/erkennen", "subst.dekl-a/erkennen"]);
    expect(buildDueRound([entry(puella)], u, p, NOW, seeded(1)).tasks.every((t) => t.type === "identify")).toBe(true);
  });

  it("orders due units by box, then error rate, then oldest; not due ones are not due", () => {
    const p = progress(
      row("subst.nom", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(2), correctCount: 5, wrongCount: 0 }),
      row("subst.akk", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(2), correctCount: 1, wrongCount: 3 }),
      row("subst.dat", "erkennen", { box: 4, lastAskedAt: DAYS_AGO(1) }),
      row("subst.dekl-a", "erkennen", { box: 3, lastAskedAt: DAYS_AGO(5) }),
    );
    const units = dueUnits([entry(puella)], ALL_UNLOCKED, p, NOW);
    expect(unitIds(units.due.filter((x) => x.mode === "erkennen"))).toEqual(["subst.akk/erkennen", "subst.nom/erkennen", "subst.dekl-a/erkennen"]);
    expect(unitIds(units.due)).not.toContain("subst.dat/erkennen");
  });

  it("weak = not due with a mistake in the last 30 days, newest mistake first; old mistakes are not weak", () => {
    const p = progress(
      row("subst.nom", "erkennen", { box: 2, lastAskedAt: NOW, lastWrongAt: DAYS_AGO(3), wrongCount: 1 }),
      row("subst.akk", "erkennen", { box: 3, lastAskedAt: NOW, lastWrongAt: DAYS_AGO(1), wrongCount: 1 }),
      row("subst.dat", "erkennen", { box: 5, lastAskedAt: NOW, lastWrongAt: DAYS_AGO(40), wrongCount: 9 }),
      row("subst.dekl-a", "erkennen", { box: 5, lastAskedAt: NOW }),
    );
    const units = dueUnits([entry(puella)], lessons(["subst.nom", "subst.akk", "subst.dat", "subst.dekl-a"]), p, NOW);
    // neue Bilden-Einheiten sind fällig, Erkennen ist heute schon bewertet
    expect(units.due.every((x) => x.mode === "bilden")).toBe(true);
    expect(unitIds(units.weak)).toEqual(["subst.akk/erkennen", "subst.nom/erkennen"]);
  });
});

describe("buildDueRound", () => {
  it("prefers due units and fills up with weak ones", () => {
    const u = lessons(["subst.nom", "subst.akk", "subst.dekl-a"]);
    const p = progress(
      row("subst.nom", "erkennen", { box: 2, lastAskedAt: NOW, lastWrongAt: DAYS_AGO(2), wrongCount: 1 }), // schwach
      row("subst.dekl-a", "erkennen", { box: 5, lastAskedAt: NOW }), // weder fällig noch schwach
      row("subst.nom", "bilden", { box: 5, lastAskedAt: NOW }),
      row("subst.dekl-a", "bilden", { box: 5, lastAskedAt: NOW }),
    );
    const round = buildDueRound([entry(puella)], u, p, NOW, seeded(3));
    expect(round.tasks).toHaveLength(10);
    expect(round.units.map((x) => `${x.skill}/${x.mode}`)).toEqual(["subst.akk/erkennen", "subst.nom/erkennen"]);
    // fällig (akk) kommt zuerst dran
    expect(round.tasks[0].type).toBe("identify");
    expect(round.tasks[0].type === "identify" && round.tasks[0].key.startsWith("akk.")).toBe(true);
  });

  it("nothing due and nothing weak: empty round with reason", () => {
    const u = lessons(["subst.nom", "subst.dekl-a"]);
    const p = progress(
      ...["erkennen", "bilden"].flatMap((mode) => [row("subst.nom", mode, { box: 5, lastAskedAt: NOW }), row("subst.dekl-a", mode, { box: 5, lastAskedAt: NOW })]),
    );
    expect(buildDueRound([entry(puella)], u, p, NOW, seeded(1))).toMatchObject({ tasks: [], reason: "nothing-due" });
  });

  it("no unlocked grammar or no words: empty round with reason no-words", () => {
    expect(buildDueRound([], ALL_UNLOCKED, progress(), NOW, seeded(1))).toMatchObject({ tasks: [], reason: "no-words" });
  });

  it("tasks use only unlocked features, valid topic keys and forms of the word", () => {
    const u = lessons(["subst.nom", "subst.dat", "subst.dekl-a", "subst.dekl-kons"]);
    const p = progress(row("subst.dat", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(1) }), row("subst.dekl-kons", "erkennen", { box: 2, lastAskedAt: DAYS_AGO(1) }));
    const round = buildDueRound([puella, victor].map(entry), u, p, NOW, seeded(7), 40);
    expect(round.tasks.length).toBe(40);
    for (const t of round.tasks) {
      if (t.type === "sentence") throw new Error("no sentence skill is ticked");
      const l = t.vocabId === "puella" ? puella : victor;
      expect(skillFits(t.skillKey, l)).toBe(true);
      expect(t.type === "chain").toBe(false);
      if (t.type === "identify") {
        expect(t.key.startsWith("akk.")).toBe(false);
        expect(t.form).toBe(formOf(l, t.key));
        expect(t.chips.some((c) => c.startsWith("akk."))).toBe(false);
      }
      // Bilden nur, wo alle getroffenen Fertigkeiten in erkennen ≥ 2: Dativ eines kons. Wortes
      if (t.type === "build") expect([t.vocabId, t.key.slice(0, 3)]).toEqual(["victor", "dat"]);
    }
    expect(round.tasks.some((t) => t.type === "build")).toBe(true);
  });

  it("is deterministic with a fixed rng and numbers the tasks", () => {
    const a = buildDueRound([puella, ambulare].map(entry), ALL_UNLOCKED, progress(), NOW, seeded(5));
    const b = buildDueRound([puella, ambulare].map(entry), ALL_UNLOCKED, progress(), NOW, seeded(5));
    expect(a).toEqual(b);
    expect(a.tasks.map((t) => t.id)).toEqual(["1", "2", "3", "4", "5", "6", "7", "8", "9", "10"]);
  });

  it("sentence skills (ALE-103): erkennen units, sentence tasks, only when a sentence can be built", () => {
    const l1 = ["subst.nom", "subst.dekl-a", "subst.dekl-o", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat"];
    const u = lessons(l1, ["subst.akk", "satz.akk-objekt"]);
    const words = [puella, hortus, ambulare].map(entry);
    const units = dueUnits(words, u, progress(), NOW);
    expect(unitIds(units.all).filter((id) => id.startsWith("satz."))).toEqual(["satz.subjekt-praedikat/erkennen", "satz.akk-objekt/erkennen"]);
    const round = buildDueRound(words, u, progress(), NOW, seeded(3), 40);
    const sentences = round.tasks.filter((t) => t.type === "sentence");
    expect(sentences.length).toBeGreaterThan(0);
    for (const t of sentences) {
      expect(["praedikat", "satzglieder", "akkusativ"]).toContain(t.exercise);
      expect(t.roles).toEqual(["subjekt", "praedikat", "akk-objekt"]);
    }
    expect(round.tasks.map((t) => t.id)).toEqual(Array.from({ length: 40 }, (_, i) => String(i + 1)));
    // kein Verb: keine Satz-Einheit
    expect(unitIds(dueUnits([puella, hortus].map(entry), u, progress(), NOW).all).some((id) => id.startsWith("satz."))).toBe(false);
    // Akkusativ-Objekt braucht ein zweites Substantiv
    expect(unitIds(dueUnits([puella, ambulare].map(entry), u, progress(), NOW).all)).toContain("satz.subjekt-praedikat/erkennen");
    expect(unitIds(dueUnits([puella, ambulare].map(entry), u, progress(), NOW).all)).not.toContain("satz.akk-objekt/erkennen");
  });

  it("a round of only sentence units: only sentence tasks, and the round always ends", () => {
    const u = lessons(["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a", "satz.subjekt-praedikat"]);
    const done = progress(
      ...["erkennen", "bilden"].flatMap((mode) => ["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a"].map((k) => row(k, mode, { box: 5, lastAskedAt: NOW }))),
    );
    const round = buildDueRound([puella, ambulare].map(entry), u, done, NOW, seeded(2));
    expect(unitIds(round.units)).toEqual(["satz.subjekt-praedikat/erkennen"]);
    expect(round.tasks).toHaveLength(10);
    expect(round.tasks.every((t) => t.type === "sentence")).toBe(true);
  });

  it("sentence skills do not change rounds when none is ticked (same rng use as before)", () => {
    const u = lessons(["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a"]);
    const a = buildDueRound([puella, ambulare].map(entry), u, progress(), NOW, seeded(5));
    expect(a.tasks.some((t) => t.type === "sentence")).toBe(false);
  });
});
