import { describe, it, expect } from "vitest";
import { ALL_UNLOCKED, SKILL_CATALOG, SKILL_KEYS, featuresFor, isSkillKey, unlockedFrom } from "@/lib/latin/skills";
import { TOPIC_SKILLS, availableTopics, buildTasks, type Task, type TaskEntry } from "@/lib/latin/tasks";
import { taskVocabIds } from "./helpers";
import type { Lexeme } from "@/lib/latin/forms";

/** ALE-100: Fertigkeitenkatalog und Freischaltung (rein, ohne Datenbank). */
const lessons = (...lists: string[][]) => unlockedFrom(lists.map((skills) => ({ skills })));
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags: [] });
const entry = (l: Lexeme): TaskEntry => ({ lexeme: l, word: { vocabId: l.vocabId, term: l.lemma, meanings: ["x"] } });
const puella = lex("decl-a", "puell", "puella");
const ambulare = lex("conj-a", "ambul", "ambulare");
const esse = lex("esse", "", "esse");

describe("Katalog", () => {
  it("has 19 unique, stable keys including the four topic keys from ALE-99 and the three sentence keys (ALE-103)", () => {
    expect(SKILL_KEYS).toHaveLength(19);
    expect(new Set(SKILL_KEYS).size).toBe(19);
    expect(SKILL_KEYS.slice(-3)).toEqual(["satz.subjekt-praedikat", "satz.akk-objekt", "satz.dat-objekt"]);
    for (const k of TOPIC_SKILLS) expect(SKILL_KEYS).toContain(k);
    expect(SKILL_CATALOG.find((s) => s.key === "subst.dat")?.features).toEqual(["dat.sg", "dat.pl"]);
    expect(isSkillKey("subst.gen")).toBe(false);
  });
});

describe("unlockedFrom – Übergang", () => {
  it("no visible Latin lesson: everything free", () => {
    expect(lessons()).toBe(ALL_UNLOCKED);
  });
  it("one visible lesson without skills: everything free, also with others assigned (L1–L3 ohne, L4 mit Dativ)", () => {
    const u = lessons([], [], [], ["subst.dat"]);
    expect(u.all).toBe(true);
    expect(availableTopics(u)).toEqual(["dativ", "esse-posse", "verben", "nom-akk", "gemischt"]);
  });
  it("a lesson with only unknown keys counts as without skills", () => {
    expect(lessons(["subst.gen"], ["subst.dat"]).all).toBe(true);
  });
});

describe("unlockedFrom – streng", () => {
  it("is the union of all lessons", () => {
    const u = lessons(["subst.nom", "subst.dekl-a"], ["subst.akk", "subst.dekl-a"]);
    expect(u.all).toBe(false);
    expect([...u.skills].sort()).toEqual(["subst.akk", "subst.dekl-a", "subst.nom"]);
    expect([...u.features].sort()).toEqual(["akk.pl", "akk.sg", "nom.pl", "nom.sg"]);
    expect([...u.paradigms]).toEqual(["decl-a"]);
  });
  it("Rückfall: a case without a declension frees all declensions, a person without a conjugation all regular ones", () => {
    expect([...lessons(["subst.dat"]).paradigms].sort()).toEqual(["decl-a", "decl-kons", "decl-o"]);
    expect([...lessons(["verb.3p"]).paradigms].sort()).toEqual(["conj-a", "conj-e", "conj-i", "conj-kons", "conj-kons-i"]);
    expect([...lessons(["verb.3p", "verb.konj-e"]).paradigms]).toEqual(["conj-e"]);
  });
  it("Rückfall per lesson: another released lesson never locks anything (monotonic)", () => {
    const l1 = ["subst.nom-akk"];
    const l2 = ["subst.dat", "subst.dekl-a"];
    expect([...lessons(l1).paradigms].sort()).toEqual(["decl-a", "decl-kons", "decl-o"]);
    expect([...lessons(l1, l2).paradigms].sort()).toEqual(["decl-a", "decl-kons", "decl-o"]);
    expect([...lessons(["verb.3p"], ["verb.1-2p", "verb.konj-a"]).paradigms].sort()).toEqual(["conj-a", "conj-e", "conj-i", "conj-kons", "conj-kons-i"]);
    // mit Deklination in derselben Lektion bleibt es eingeschränkt
    expect([...lessons(["subst.nom-akk", "subst.dekl-a"], ["subst.dat", "subst.dekl-o"]).paradigms].sort()).toEqual(["decl-a", "decl-o"]);
    // Teilmenge der Lektionen → Teilmenge der Freischaltung
    const sets = [["subst.nom", "subst.dekl-a"], ["subst.akk"], ["subst.dekl-kons"], ["verb.esse-posse"], ["verb.3p", "verb.konj-e"]];
    for (let mask = 1; mask < 1 << sets.length; mask++) {
      const some = sets.filter((_, i) => mask & (1 << i));
      const all = lessons(...sets);
      const part = lessons(...some);
      for (const p of part.paradigms) expect(all.paradigms.has(p)).toBe(true);
      for (const f of part.features) expect(all.features.has(f)).toBe(true);
    }
  });

  it("no Rückfall without features: a declension alone gives no noun topic", () => {
    expect([...lessons(["subst.dekl-a"]).paradigms]).toEqual(["decl-a"]);
    expect(availableTopics(lessons(["subst.dekl-a"]))).toEqual([]);
  });
  it("every topic key alone makes its topic available", () => {
    expect(availableTopics(lessons(["subst.dat"]))).toEqual(["dativ", "gemischt"]);
    expect(availableTopics(lessons(["subst.nom-akk"]))).toEqual(["nom-akk", "gemischt"]);
    expect(availableTopics(lessons(["verb.praesens"]))).toEqual(["verben", "gemischt"]);
    expect(availableTopics(lessons(["verb.esse-posse"]))).toEqual(["esse-posse", "gemischt"]);
  });
  it("esse/posse always with all six persons, regular verbs only with their own persons", () => {
    const u = lessons(["verb.esse-posse", "verb.3p"]);
    expect([...featuresFor(esse, u)]).toEqual(["1sg", "2sg", "3sg", "1pl", "2pl", "3pl"]);
    expect([...featuresFor(ambulare, u)].sort()).toEqual(["3pl", "3sg"]);
    expect([...featuresFor(puella, u)]).toEqual([]);
  });
  it("only esse/posse: mixed rounds contain no regular verbs, esse tasks use all persons", () => {
    const u = lessons(["verb.esse-posse"]);
    const tasks: Task[] = [];
    for (let i = 0; i < 30; i++) tasks.push(...buildTasks("gemischt", [entry(ambulare), entry(esse), entry(puella)], u));
    expect(tasks.length).toBeGreaterThan(0);
    expect(new Set(tasks.flatMap(taskVocabIds))).toEqual(new Set(["esse"]));
    const keys = new Set(tasks.flatMap((t) => (t.type === "chain" ? t.steps.map((s) => s.key) : t.type === "sort" || t.type === "lemma" ? [] : [t.key])));
    expect(keys.has("1sg") || keys.has("2pl")).toBe(true);
  });
});
