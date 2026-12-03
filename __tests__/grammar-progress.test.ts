import { describe, it, expect } from "vitest";
import type { Lexeme } from "@/lib/latin/forms";
import { ALL_UNLOCKED, LEITNER_SKILL_KEYS, SKILL_KEYS, leitnerSkillUnlocked, skillsFor, unlockedFrom, unlockedSkillsFor } from "@/lib/latin/skills";
import { NEW_PROGRESS, modeOf, nextGrammarState, type GrammarProgressState } from "@/lib/latin/progress";

/** ALE-101: Abbildung Aufgabe → Fertigkeiten und Fachregel (rein, ohne Datenbank). Zeitpunkte in UTC, damit `test:tz` greift. */
const lex = (paradigm: Lexeme["paradigm"], stem: string, lemma: string, flags: Lexeme["flags"] = []): Lexeme => ({ vocabId: lemma, paradigm, stem, lemma, flags });
const lessons = (...lists: string[][]) => unlockedFrom(lists.map((skills) => ({ skills })));

const puella = lex("decl-a", "puell", "puella");
const victor = lex("decl-kons", "victor", "victor");
const ambulare = lex("conj-a", "ambul", "ambulare");
const currere = lex("conj-kons", "curr", "currere");
const esse = lex("esse", "", "esse");
const posse = lex("posse", "", "posse");

describe("Leitner-Fertigkeiten", () => {
  it("are the catalog without the two collective keys", () => {
    expect(LEITNER_SKILL_KEYS).toHaveLength(17);
    expect(LEITNER_SKILL_KEYS).not.toContain("subst.nom-akk");
    expect(LEITNER_SKILL_KEYS).not.toContain("verb.praesens");
    for (const k of LEITNER_SKILL_KEYS) expect(SKILL_KEYS).toContain(k);
  });
});

describe("skillsFor", () => {
  it("dative task with an a-word: case and declension (Beispiel aus dem Issue)", () => {
    expect(skillsFor(puella, ["dat.sg"])).toEqual(["subst.dat", "subst.dekl-a"]);
  });
  it("ambiguous form: every reading counts", () => {
    expect(skillsFor(puella, ["dat.sg", "nom.pl"])).toEqual(["subst.nom", "subst.dat", "subst.dekl-a"]);
  });
  it("consonant declension and conjugation", () => {
    expect(skillsFor(victor, ["akk.sg"])).toEqual(["subst.akk", "subst.dekl-kons"]);
    expect(skillsFor(currere, ["3pl"])).toEqual(["verb.3p", "verb.konj-kons"]);
    expect(skillsFor(ambulare, ["1sg", "2pl"])).toEqual(["verb.1-2p", "verb.konj-a"]);
  });
  it("esse/posse only via verb.esse-posse, never via persons", () => {
    expect(skillsFor(esse, ["1sg"])).toEqual(["verb.esse-posse"]);
    expect(skillsFor(posse, ["3pl"])).toEqual(["verb.esse-posse"]);
  });
  it("ignores keys of the other word kind", () => {
    expect(skillsFor(puella, ["1sg"])).toEqual(["subst.dekl-a"]);
  });
});

describe("leitnerSkillUnlocked", () => {
  it("everything in the transition (all)", () => {
    for (const k of LEITNER_SKILL_KEYS) expect(leitnerSkillUnlocked(k, ALL_UNLOCKED)).toBe(true);
  });
  it("declensions unlocked by the fallback count without being ticked", () => {
    const u = lessons(["subst.nom"]); // Kasus ohne Deklination → alle Deklinationen
    expect(leitnerSkillUnlocked("subst.nom", u)).toBe(true);
    expect(leitnerSkillUnlocked("subst.dekl-kons", u)).toBe(true);
    expect(leitnerSkillUnlocked("subst.akk", u)).toBe(false);
    expect(leitnerSkillUnlocked("verb.konj-a", u)).toBe(false);
  });
  it("collective key ticked: its fine skills are unlocked", () => {
    const u = lessons(["subst.nom-akk", "subst.dekl-a"]);
    expect(leitnerSkillUnlocked("subst.nom", u)).toBe(true);
    expect(leitnerSkillUnlocked("subst.akk", u)).toBe(true);
    expect(leitnerSkillUnlocked("subst.dekl-o", u)).toBe(false);
  });
  it("only esse/posse: no person skills", () => {
    const u = lessons(["verb.esse-posse"]);
    expect(leitnerSkillUnlocked("verb.esse-posse", u)).toBe(true);
    expect(leitnerSkillUnlocked("verb.1-2p", u)).toBe(false);
    expect(leitnerSkillUnlocked("verb.3p", u)).toBe(false);
  });
  it("sentence skills (ALE-103): ticked and their forms free; form tasks never hit them", () => {
    const l1 = ["subst.nom", "subst.dekl-a", "verb.3p", "verb.konj-a"];
    expect(leitnerSkillUnlocked("satz.subjekt-praedikat", lessons(l1))).toBe(false);
    expect(leitnerSkillUnlocked("satz.subjekt-praedikat", lessons([...l1, "satz.subjekt-praedikat"]))).toBe(true);
    // nur esse als Verb reicht für Subjekt/Prädikat
    expect(leitnerSkillUnlocked("satz.subjekt-praedikat", lessons(["subst.nom", "verb.esse-posse", "satz.subjekt-praedikat"]))).toBe(true);
    // ohne Verb bzw. ohne Nominativ nicht
    expect(leitnerSkillUnlocked("satz.subjekt-praedikat", lessons(["subst.nom", "satz.subjekt-praedikat"]))).toBe(false);
    expect(leitnerSkillUnlocked("satz.subjekt-praedikat", lessons(["verb.3p", "satz.subjekt-praedikat"]))).toBe(false);
    // Objekt-Fertigkeit braucht ihren Kasus
    expect(leitnerSkillUnlocked("satz.akk-objekt", lessons([...l1, "satz.akk-objekt"]))).toBe(false);
    expect(leitnerSkillUnlocked("satz.akk-objekt", lessons([...l1, "subst.akk", "satz.akk-objekt"]))).toBe(true);
    expect(leitnerSkillUnlocked("satz.dat-objekt", lessons([...l1, "subst.akk", "satz.dat-objekt"]))).toBe(false);
    expect(leitnerSkillUnlocked("satz.dat-objekt", lessons([...l1, "subst.dat", "satz.dat-objekt"]))).toBe(true);
    // Satz-Fertigkeiten schalten keine Formen frei
    const only = lessons(["satz.subjekt-praedikat", "satz.akk-objekt", "satz.dat-objekt"]);
    expect([only.features.size, only.paradigms.size, only.all]).toEqual([0, 0, false]);
    for (const keys of [["nom.sg", "akk.pl", "dat.sg"], ["3sg", "1pl"]] as const) {
      expect(skillsFor(puella, keys).some((k) => k.startsWith("satz."))).toBe(false);
      expect(skillsFor(lex("conj-a", "ambul", "ambulare"), keys).some((k) => k.startsWith("satz."))).toBe(false);
    }
  });
  it("unlockedSkillsFor drops locked skills", () => {
    const u = lessons(["subst.dat", "subst.dekl-a"]);
    expect(unlockedSkillsFor(puella, ["dat.sg", "nom.pl"], u)).toEqual(["subst.dat", "subst.dekl-a"]);
  });
});

describe("modeOf", () => {
  it("identify is erkennen, build and chain are bilden", () => {
    expect(modeOf("identify")).toBe("erkennen");
    expect(modeOf("build")).toBe("bilden");
    expect(modeOf("chain")).toBe("bilden");
  });
});

describe("nextGrammarState", () => {
  const state = (over: Partial<GrammarProgressState>): GrammarProgressState => ({ ...NEW_PROGRESS, ...over });
  // Winterzeit: Berlin = UTC+1
  const day1 = new Date("2026-12-01T10:00:00Z");
  const day1Late = new Date("2026-12-01T22:30:00Z"); // 23:30 Berlin, noch Tag 1
  const day2Early = new Date("2026-12-01T23:30:00Z"); // 00:30 Berlin, schon Tag 2
  const day4 = new Date("2026-12-04T10:00:00Z");

  it("new unit: correct moves to box 2, counts and remembers the evaluation", () => {
    const s = nextGrammarState(NEW_PROGRESS, true, day1);
    expect(s).toEqual({ box: 2, correctCount: 1, wrongCount: 0, lastAskedAt: day1, lastWrongAt: null });
  });

  it("wrong always drops to box 1 and records the mistake", () => {
    const s = nextGrammarState(state({ box: 4, lastAskedAt: new Date("2026-11-20T10:00:00Z") }), false, day1);
    expect(s).toMatchObject({ box: 1, wrongCount: 1, lastAskedAt: day1, lastWrongAt: day1 });
  });

  it("at most one box change per Berlin day: no second rise on the same day", () => {
    const once = nextGrammarState(NEW_PROGRESS, true, day1);
    const twice = nextGrammarState(once, true, day1Late);
    expect(twice).toMatchObject({ box: 2, correctCount: 2, lastAskedAt: day1 });
  });

  it("no rise again after a fall on the same day", () => {
    const fell = nextGrammarState(state({ box: 3, lastAskedAt: new Date("2026-11-20T10:00:00Z") }), false, day1);
    const again = nextGrammarState(fell, true, day1Late);
    expect(again).toMatchObject({ box: 1, correctCount: 1, wrongCount: 1, lastAskedAt: day1 });
  });

  it("a fall after a rise on the same day is still one change against the start of the day", () => {
    const rose = nextGrammarState(state({ box: 3, lastAskedAt: new Date("2026-11-20T10:00:00Z") }), true, day1);
    expect(rose.box).toBe(4);
    const fell = nextGrammarState(rose, false, day1Late);
    expect(fell).toMatchObject({ box: 1, lastAskedAt: day1Late, lastWrongAt: day1Late });
  });

  it("the next Berlin day starts at midnight Berlin, not UTC", () => {
    const once = nextGrammarState(NEW_PROGRESS, true, day1);
    // Fach 2: 1 Tag Abstand – 00:30 Berlin am Folgetag ist fällig, auch wenn es in UTC noch Tag 1 ist
    expect(nextGrammarState(once, true, day2Early)).toMatchObject({ box: 3, lastAskedAt: day2Early });
    expect(nextGrammarState(once, true, day1Late)).toMatchObject({ box: 2, lastAskedAt: day1 });
  });

  it("correct but not due: only the counter (e.g. via the topic choice)", () => {
    const s = nextGrammarState(state({ box: 3, lastAskedAt: new Date("2026-11-30T10:00:00Z") }), true, day1);
    expect(s).toMatchObject({ box: 3, correctCount: 1, lastAskedAt: new Date("2026-11-30T10:00:00Z") });
  });

  it("box 3 is due after three Berlin days", () => {
    expect(nextGrammarState(state({ box: 3, lastAskedAt: day1 }), true, day4)).toMatchObject({ box: 4, lastAskedAt: day4 });
  });

  it("box 5 stays, the evaluation date is renewed", () => {
    const s = nextGrammarState(state({ box: 5, lastAskedAt: new Date("2026-11-01T10:00:00Z") }), true, day1);
    expect(s).toMatchObject({ box: 5, lastAskedAt: day1 });
  });
});
